const express = require('express');
const axios = require('axios');
const bodyParser = require('body-parser');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = 8000;

// ============================================================================
// FLUTTERWAVE CONFIGURATION - REPLACE WITH YOUR KEYS
// ============================================================================
const FLW_PUBLIC_KEY = 'FLWPUBK_TEST-99c480702ef34363a5cd865a4989bf70-X';
const FLW_SECRET_KEY = 'FLWSECK_TEST-23597bae437cc19d9fa9c084207a88ec-X';
const FLW_ENCRYPTION_KEY = 'FLWSECK_TESTcffc758d1849';

// Middleware
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Store orders in memory (use database in production)
let orders = [];
let pendingPayments = {};

// Menu Data
const MENU = {
appetizers: [
{
id: 1,
name: "Spring Rolls",
description: "Crispy vegetable spring rolls with sweet chili sauce",
price: 8.99,
image: "https://images.unsplash.com/photo-1533622597524-a1215e26c0a2?w=400"
},
{
id: 2,
name: "Chicken Wings",
description: "6 pieces with your choice of sauce",
price: 12.99,
image: "https://images.unsplash.com/photo-1567620832903-9fc6debc209f?w=400"
},
{
id: 3,
name: "Garlic Bread",
description: "Toasted bread with garlic butter and herbs",
price: 6.99,
image: "https://images.unsplash.com/photo-1573140401552-3fab0b24306f?w=400"
}
],
main_courses: [
{
id: 4,
name: "Grilled Salmon",
description: "Fresh salmon with lemon butter sauce and vegetables",
price: 24.99,
image: "https://images.unsplash.com/photo-1485921325833-c519f76c4927?w=400"
},
{
id: 5,
name: "Chicken Parmesan",
description: "Breaded chicken breast with marinara and mozzarella",
price: 18.99,
image: "https://images.unsplash.com/photo-1632778149955-e80f8ceca2e8?w=400"
},
{
id: 6,
name: "Beef Burger",
description: "Angus beef patty with lettuce, tomato, and fries",
price: 15.99,
image: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400"
},
{
id: 7,
name: "Margherita Pizza",
description: "Fresh mozzarella, tomato sauce, and basil",
price: 16.99,
image: "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=400"
}
],
desserts: [
{
id: 8,
name: "Chocolate Cake",
description: "Rich chocolate layer cake with ganache",
price: 8.99,
image: "https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=400"
},
{
id: 9,
name: "Cheesecake",
description: "New York style with berry compote",
price: 9.99,
image: "https://images.unsplash.com/photo-1533134242-a8d2e0a7c14e?w=400"
}
],
beverages: [
{
id: 10,
name: "Soft Drinks",
description: "Coke, Sprite, Fanta, or Iced Tea",
price: 2.99,
image: "https://images.unsplash.com/photo-1581006852262-e4307cf6283a?w=400"
},
{
id: 11,
name: "Fresh Juice",
description: "Orange, Apple, or Mango",
price: 4.99,
image: "https://images.unsplash.com/photo-1600271886742-f049cd451bba?w=400"
}
]
};

// Routes
app.get('/', (req, res) => {
res.render('index', {
menu: MENU,
flutterwavePublicKey: FLWPUBK_TEST-99c480702ef34363a5cd865a4989bf70-X
});
});

app.post('/initialize-payment', async (req, res) => {
try {
const { customer, items, amount, orderType, instructions } = req.body;

const txRef = `ORDER-${crypto.randomBytes(8).toString('hex').toUpperCase()}-${Date.now()}`;

pendingPayments[txRef] = {
customer,
items,
total: amount,
orderType,
instructions: instructions || '',
timestamp: new Date().toISOString()
};

const paymentData = {
tx_ref: txRef,
amount: parseFloat(amount),
currency: "USD",
redirect_url: `${req.protocol}://${req.get('host')}/verify-payment`,
customer: {
email: customer.email,
name: customer.name,
phonenumber: customer.phone
},
customizations: {
title: "Delicious Restaurant",
description: "Order from Delicious Restaurant",
logo: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=100"
},
meta: {
order_type: orderType,
customer_address: customer.address || 'N/A'
}
};

const response = await axios.post(
'https://api.flutterwave.com/v3/payments',
paymentData,
{
headers: {
'Authorization': `Bearer FLWPUBK_TEST-99c480702ef34363a5cd865a4989bf70-X`,
'Content-Type': 'application/json'
}
}
);

if (response.data.status === 'success') {
res.json({
success: true,
payment_url: response.data.data.link,
tx_ref: txRef
});
} else {
res.status(400).json({
success: false,
message: 'Payment initialization failed'
});
}

} catch (error) {
console.error('Error initializing payment:', error.response?.data || error.message);
res.status(500).json({
success: false,
message: error.response?.data?.message || error.message
});
}
});

app.get('/verify-payment', async (req, res) => {
const { transaction_id, tx_ref, status } = req.query;

if (status !== 'successful') {
return res.render('payment_failed', {
message: "Payment was not completed"
});
}

try {
const response = await axios.get(
`https://api.flutterwave.com/v3/transactions/${transaction_id}/verify`,
{
headers: {
'Authorization': `Bearer FLWSECK_TEST-23597bae437cc19d9fa9c084207a88ec-X`
}
}
);

const paymentData = response.data.data;

if (paymentData.status === 'successful' && pendingPayments[tx_ref]) {
const orderData = pendingPayments[tx_ref];

if (parseFloat(paymentData.amount) >= parseFloat(orderData.total)) {
orderData.orderId = orders.length + 1;
orderData.txRef = tx_ref;
orderData.transactionId = transaction_id;
orderData.paymentStatus = 'paid';
orderData.confirmedAt = new Date().toISOString();

orders.push(orderData);
delete pendingPayments[tx_ref];

console.log('\n' + '='.repeat(70));
console.log(`✅ PAYMENT SUCCESSFUL - ORDER #${orderData.orderId}`);
console.log('='.repeat(70));
console.log(`Transaction ID: ${transaction_id}`);
console.log(`Customer: ${orderData.customer.name}`);
console.log(`Phone: ${orderData.customer.phone}`);
console.log(`Email: ${orderData.customer.email}`);
console.log(`Type: ${orderData.orderType.toUpperCase()}`);
if (orderData.orderType === 'delivery') {
console.log(`Address: ${orderData.customer.address}`);
}
console.log('\nItems:');
orderData.items.forEach(item => {
console.log(` - ${item.name} x${item.quantity} = $${(item.price * item.quantity).toFixed(2)}`);
});
console.log(`\nTotal Paid: $${orderData.total}`);
console.log('='.repeat(70) + '\n');

return res.render('payment_success', { order: orderData });
} else {
return res.render('payment_failed', {
message: "Payment amount mismatch"
});
}
} else {
return res.render('payment_failed', {
message: "Payment verification failed"
});
}

} catch (error) {
console.error('Error verifying payment:', error.response?.data || error.message);
return res.render('payment_failed', {
message: error.message
});
}
});

app.get('/orders', (req, res) => {
res.render('orders', { orders });
});

app.get('/api/orders', (req, res) => {
res.json(orders);
});

app.listen(PORT, () => {
console.log('\n' + '='.repeat(70));
console.log('🍽️ RESTAURANT WITH FLUTTERWAVE PAYMENT - STARTED');
console.log('='.repeat(70));
console.log(`📱 Customer Menu: http://localhost:${PORT}`);
console.log(`📋 View Orders: http://localhost:${PORT}/orders`);
console.log('💳 Using Flutterwave Payment Gateway');
console.log('🔑 Remember to add your Flutterwave API keys!');
console.log('='.repeat(70) + '\n');
});
