import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { z } from 'zod';
import { query, pool } from './db.js';
import { authenticate, allow, signToken } from './auth.js';

dotenv.config();
const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_ORIGIN?.split(',') || 'http://localhost:5173' }));
app.use(rateLimit({ windowMs: 15*60*1000, limit: 300, standardHeaders: true, legacyHeaders: false }));
// Paystack webhook needs raw bytes for signature verification.
app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), async (req,res) => {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) return res.sendStatus(503);
  const signature = req.headers['x-paystack-signature'];
  const digest = crypto.createHmac('sha512', secret).update(req.body).digest('hex');
  if (!signature || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(digest))) return res.sendStatus(401);
  try {
    const event = JSON.parse(req.body.toString());
    if (event.event === 'charge.success' && event.data?.reference) {
      await query("UPDATE payments SET status='success', provider_reference=$1, updated_at=NOW() WHERE reference=$1", [event.data.reference]);
    }
    return res.sendStatus(200);
  } catch { return res.sendStatus(400); }
});
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req,res)=>res.json({status:'ok',service:'Online Restaurant Marketplace API'}));

app.post('/api/auth/register', async (req,res) => {
  const schema = z.object({name:z.string().min(2).max(100),email:z.string().email(),password:z.string().min(10).max(100),phone:z.string().max(30).optional()});
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:'Invalid registration details',details:parsed.error.flatten()});
  try {
    const {name,email,password,phone} = parsed.data;
    const hash = await bcrypt.hash(password,12);
    const result = await query("INSERT INTO users(name,email,password_hash,phone,role) VALUES($1,$2,$3,$4,'customer') RETURNING id,name,email,role", [name,email.toLowerCase(),hash,phone || null]);
    const user = result.rows[0]; res.status(201).json({user,token:signToken(user)});
  } catch(e) { if(e.code==='23505') return res.status(409).json({error:'Email already registered'}); res.status(500).json({error:'Could not create account'}); }
});

app.post('/api/auth/login', async (req,res) => {
  const parsed = z.object({email:z.string().email(),password:z.string().min(1)}).safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:'Enter a valid email and password'});
  const r = await query('SELECT id,name,email,role,password_hash FROM users WHERE email=$1 AND is_active=true',[parsed.data.email.toLowerCase()]);
  if(!r.rowCount || !(await bcrypt.compare(parsed.data.password,r.rows[0].password_hash))) return res.status(401).json({error:'Incorrect email or password'});
  const {password_hash,...user}=r.rows[0]; res.json({user,token:signToken(user)});
});
app.get('/api/auth/me',authenticate,(req,res)=>res.json({user:req.user}));

app.get('/api/menu', async (_req,res)=>{
  const r=await query(`SELECT m.id,m.name,m.description,m.price,m.image_url,m.category,r.id AS restaurant_id,r.name AS restaurant_name
    FROM menu_items m JOIN restaurants r ON r.id=m.restaurant_id WHERE m.is_available=true AND r.is_active=true ORDER BY m.created_at DESC LIMIT 100`);
  res.json({items:r.rows});
});

app.get('/api/restaurants',async(_req,res)=>{
  const r=await query('SELECT id,name,description,city,delivery_fee,minimum_order FROM restaurants WHERE is_active=true ORDER BY name');
  res.json({restaurants:r.rows});
});

app.post('/api/orders',authenticate,allow('customer'),async(req,res)=>{
  const parsed=z.object({restaurantId:z.string().uuid(),items:z.array(z.object({menuItemId:z.string().uuid(),quantity:z.number().int().min(1).max(50)})).min(1),deliveryAddress:z.string().min(5).max(500),phone:z.string().min(7).max(30)}).safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid order details'});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const ids=parsed.data.items.map(x=>x.menuItemId);
    const products=await client.query('SELECT id,restaurant_id,name,price FROM menu_items WHERE id=ANY($1::uuid[]) AND is_available=true',[ids]);
    if(products.rowCount!==ids.length || products.rows.some(p=>p.restaurant_id!==parsed.data.restaurantId)) throw new Error('Some menu items are unavailable');
    const total=parsed.data.items.reduce((sum,item)=>sum+Number(products.rows.find(p=>p.id===item.menuItemId).price)*item.quantity,0);
    const restaurant=await client.query('SELECT delivery_fee FROM restaurants WHERE id=$1 AND is_active=true',[parsed.data.restaurantId]);
    if(!restaurant.rowCount) throw new Error('Restaurant unavailable');
    const delivery=Number(restaurant.rows[0].delivery_fee);
    const order=await client.query(`INSERT INTO orders(customer_id,restaurant_id,total_amount,delivery_fee,status,delivery_address,customer_phone)
      VALUES($1,$2,$3,$4,'pending',$5,$6) RETURNING *`,[req.user.id,parsed.data.restaurantId,total,delivery,parsed.data.deliveryAddress,parsed.data.phone]);
    for(const item of parsed.data.items){
      const p=products.rows.find(x=>x.id===item.menuItemId);
      await client.query('INSERT INTO order_items(order_id,menu_item_id,item_name,unit_price,quantity) VALUES($1,$2,$3,$4,$5)',[order.rows[0].id,p.id,p.name,p.price,item.quantity]);
    }
    await client.query('COMMIT');res.status(201).json({order:order.rows[0]});
  }catch(e){await client.query('ROLLBACK');res.status(400).json({error:e.message||'Could not create order'});}
  finally{client.release();}
});

app.get('/api/orders',authenticate,async(req,res)=>{
  let sql=`SELECT o.*,r.name AS restaurant_name,u.name AS customer_name FROM orders o JOIN restaurants r ON r.id=o.restaurant_id JOIN users u ON u.id=o.customer_id`;
  const params=[];
  if(req.user.role==='customer'){params.push(req.user.id);sql+=' WHERE o.customer_id=$1';}
  else if(req.user.role==='restaurant'||req.user.role==='inventory'){params.push(req.user.id);sql+=' JOIN restaurant_members rm ON rm.restaurant_id=o.restaurant_id WHERE rm.user_id=$1';}
  else if(req.user.role==='delivery'){sql+=" WHERE o.status IN ('ready','assigned','picked_up','on_the_way')";}
  sql+=' ORDER BY o.created_at DESC LIMIT 100';
  const r=await query(sql,params);res.json({orders:r.rows});
});

app.patch('/api/orders/:id/status',authenticate,allow('restaurant','delivery','admin'),async(req,res)=>{
  const allowed=['accepted','preparing','ready','assigned','picked_up','on_the_way','delivered','cancelled'];
  if(!allowed.includes(req.body.status))return res.status(400).json({error:'Invalid status'});
  const r=await query('UPDATE orders SET status=$1,updated_at=NOW() WHERE id=$2 RETURNING *',[req.body.status,req.params.id]);
  if(!r.rowCount)return res.status(404).json({error:'Order not found'});
  res.json({order:r.rows[0]});
});

app.get('/api/inventory',authenticate,allow('restaurant','inventory','admin'),async(req,res)=>{
  const r=await query('SELECT * FROM inventory_items ORDER BY name');res.json({items:r.rows});
});
app.post('/api/inventory',authenticate,allow('restaurant','inventory','admin'),async(req,res)=>{
  const p=z.object({restaurantId:z.string().uuid(),name:z.string().min(2),quantity:z.number().min(0),unit:z.string().min(1),reorderLevel:z.number().min(0)}).safeParse(req.body);
  if(!p.success)return res.status(400).json({error:'Invalid inventory item'});
  const r=await query(`INSERT INTO inventory_items(restaurant_id,name,quantity,unit,reorder_level) VALUES($1,$2,$3,$4,$5)
    ON CONFLICT(restaurant_id,name) DO UPDATE SET quantity=EXCLUDED.quantity,unit=EXCLUDED.unit,reorder_level=EXCLUDED.reorder_level,updated_at=NOW() RETURNING *`,
    [p.data.restaurantId,p.data.name,p.data.quantity,p.data.unit,p.data.reorderLevel]);
  res.status(201).json({item:r.rows[0]});
});
app.post('/api/supplies/requests',authenticate,allow('restaurant','inventory'),async(req,res)=>{
  const p=z.object({restaurantId:z.string().uuid(),supplierId:z.string().uuid().optional(),resourceName:z.string().min(2),quantity:z.number().positive(),unit:z.string().min(1),neededBy:z.string().optional()}).safeParse(req.body);
  if(!p.success)return res.status(400).json({error:'Invalid supply request'});
  const r=await query(`INSERT INTO supply_requests(restaurant_id,supplier_id,resource_name,quantity,unit,needed_by,status)
    VALUES($1,$2,$3,$4,$5,$6,'open') RETURNING *`,[p.data.restaurantId,p.data.supplierId||null,p.data.resourceName,p.data.quantity,p.data.unit,p.data.neededBy||null]);
  res.status(201).json({request:r.rows[0]});
});

app.post('/api/payments/initialize',authenticate,async(req,res)=>{
  const p=z.object({orderId:z.string().uuid(),email:z.string().email()}).safeParse(req.body);
  if(!p.success)return res.status(400).json({error:'Invalid payment details'});
  if(!process.env.PAYSTACK_SECRET_KEY)return res.status(503).json({error:'Online payments are not configured yet'});
  const o=await query('SELECT id,customer_id,total_amount,delivery_fee FROM orders WHERE id=$1',[p.data.orderId]);
  if(!o.rowCount||o.rows[0].customer_id!==req.user.id)return res.status(404).json({error:'Order not found'});
  const amount=Math.round((Number(o.rows[0].total_amount)+Number(o.rows[0].delivery_fee))*100);
  const reference=`orm_${o.rows[0].id}_${Date.now()}`;
  const response=await fetch(`${process.env.PAYSTACK_BASE_URL||'https://api.paystack.co'}/transaction/initialize`,{
    method:'POST',headers:{Authorization:`Bearer ${process.env.PAYSTACK_SECRET_KEY}`,'Content-Type':'application/json'},
    body:JSON.stringify({email:p.data.email,amount,reference,metadata:{order_id:o.rows[0].id}})
  });
  const data=await response.json();
  if(!response.ok||!data.status)return res.status(502).json({error:'Payment provider could not initialize transaction'});
  await query("INSERT INTO payments(order_id,reference,amount_kobo,status,provider) VALUES($1,$2,$3,'pending','paystack')",[o.rows[0].id,reference,amount]);
  res.json({authorization_url:data.data.authorization_url,reference});
});

app.use((err,_req,res,_next)=>{console.error(err);res.status(500).json({error:'Unexpected server error'});});
const port=Number(process.env.PORT||4000);
app.listen(port,()=>console.log(`API listening on http://localhost:${port}`));
