
// ===== debug.js - اختبار الاتصال بقاعدة البيانات =====
const { Pool } = require('pg');
const dotenv = require('dotenv');

dotenv.config();

console.log('🔍 اختبار الاتصال بقاعدة البيانات...');
console.log('📍 DATABASE_URL:', process.env.DATABASE_URL ? '✅ موجودة' : '❌ غير موجودة');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

pool.on('error', (err) => {
    console.error('❌ Pool Error:', err.message);
});

async function testConnection() {
    try {
        console.log('⏳ جاري الاتصال...');
        const result = await pool.query('SELECT NOW()');
        console.log('✅ الاتصال بنجاح!');
        console.log('⏰ الوقت من الـ DB:', result.rows[0].now);

        // اختبر جدول orders
        console.log('\n📊 اختبار جدول orders...');
        const ordersResult = await pool.query('SELECT COUNT(*) FROM orders');
        console.log('✅ عدد الطلبات:', ordersResult.rows[0].count);

        // اختبر الإحصائيات
        console.log('\n📈 اختبار الإحصائيات...');
        const statsResult = await pool.query(`
            SELECT 
                COUNT(*) as total,
                SUM(price) as revenue
            FROM orders
        `);
        console.log('✅ الإحصائيات:', statsResult.rows[0]);

        console.log('\n✅ جميع الاختبارات نجحت!');
        process.exit(0);
    } catch (err) {
        console.error('❌ خطأ:', err.message);
        console.error('📝 تفاصيل:', err);
        process.exit(1);
    }
}

testConnection();