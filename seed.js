import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { query, pool } from './db.js';
dotenv.config();
const demo=[
 ['Platform Admin','admin@example.com','admin'],
 ['Kano Restaurant','restaurant@example.com','restaurant'],
 ['Demo Customer','customer@example.com','customer'],
 ['Demo Rider','delivery@example.com','delivery'],
 ['Demo Supplier','supplier@example.com','supplier']
];
try{
 const ids={};
 for(const [name,email,role] of demo){
  const hash=await bcrypt.hash('ChangeMe123!',12);
  const r=await query(`INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,$4)
   ON CONFLICT(email) DO UPDATE SET name=EXCLUDED.name RETURNING id`,[name,email,hash,role]);
  ids[role]=r.rows[0].id;
 }
 const restaurant=await query(`INSERT INTO restaurants(owner_id,name,description,city,delivery_fee,minimum_order)
 VALUES($1,'Kano Kitchen','Demo restaurant for local Kano food orders','Kano',1000,1500)
 ON CONFLICT(owner_id,name) DO UPDATE SET description=EXCLUDED.description RETURNING id`,[ids.restaurant]);
 const rid=restaurant.rows[0].id;
 await query('INSERT INTO restaurant_members(restaurant_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[rid,ids.restaurant]);
 await query(`INSERT INTO menu_items(restaurant_id,name,description,price,category) VALUES
 ($1,'Jollof Rice and Chicken','Nigerian jollof rice with grilled chicken',4500,'Local meals'),
 ($1,'Fried Rice','Vegetable fried rice',4000,'Local meals'),
 ($1,'Beef Burger','Beef burger with fresh vegetables',5000,'Fast food')
 ON CONFLICT DO NOTHING`,[rid]);
 console.log('Seed complete. Demo password for all accounts: ChangeMe123!');
}finally{await pool.end();}
