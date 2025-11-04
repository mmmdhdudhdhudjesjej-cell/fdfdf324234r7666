// ==== server.js - محسّن لـ Vercel Hobby ====
const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const cloudinary = require('cloudinary').v2;

dotenv.config();

const app = express();

// ===== Cloudinary Configuration =====
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

// ===== Middleware =====
app.use(cors({
    origin: process.env.NODE_ENV === 'production' 
        ? [process.env.FRONTEND_URL] 
        : ['http://localhost:3000', 'http://localhost:5000'],
    credentials: true
}));

// ✅ تقليل حد الذاكرة للـ base64
app.use(express.json({ 
    limit: '10mb',  // ❌ تم تقليله من 50mb → 10mb
    charset: 'utf-8'
}));
app.use(express.urlencoded({ 
    limit: '10mb', 
    extended: true,
    charset: 'utf-8'
}));

app.set('charset', 'utf-8');

if (process.env.NODE_ENV !== 'production') {
    app.use(express.static(path.join(__dirname, 'public')));
}

// ===== قاعدة البيانات =====
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

pool.on('error', (err) => console.error('❌ Pool Error:', err));

// ===== إنشاء الجداول =====
async function initDB() {
    try {
        if (process.env.NODE_ENV !== 'production') {
            await pool.query(`DROP TABLE IF EXISTS orders CASCADE`);
        }
        
        await pool.query(`
            CREATE TABLE IF NOT EXISTS orders (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                phone VARCHAR(20) NOT NULL,
                email VARCHAR(255),
                package VARCHAR(255) NOT NULL,
                price DECIMAL(10, 2) NOT NULL,
                goal VARCHAR(255),
                weight DECIMAL(5, 2),
                height INT,
                work_nature TEXT,
                training_days VARCHAR(50),
                medical_conditions TEXT,
                image_body_url TEXT,        -- ✅ رابط الصورة بدلاً من BYTEA
                image_payment_url TEXT,
                inbody_image_url TEXT,
                status VARCHAR(50) DEFAULT 'جديد',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
        console.log('✅ جداول قاعدة البيانات جاهزة');
    } catch (err) {
        console.error('❌ خطأ في إنشاء الجداول:', err.message);
    }
}

initDB();

// ===== دالة رفع الصور إلى Cloudinary =====
async function uploadImageToCloudinary(base64String, folder) {
    try {
        if (!base64String) return null;

        const result = await cloudinary.uploader.upload(
            `data:image/jpeg;base64,${base64String}`,
            {
                folder: `orders/${folder}`,
                resource_type: 'auto',
                quality: 'auto:low'  // ✅ ضغط الصورة تلقائياً
            }
        );

        console.log(`✅ تم رفع الصورة: ${result.secure_url}`);
        return result.secure_url;
    } catch (err) {
        console.error('❌ خطأ في رفع الصورة:', err.message);
        return null;
    }
}

// ===== دالة استخراج Base64 من الطلب =====
function extractBase64(base64String) {
    if (!base64String || typeof base64String !== 'string') return null;
    
    if (base64String.includes(',')) {
        return base64String.split(',')[1];
    }
    return base64String.trim() ? base64String : null;
}

// ===== ROUTES =====

app.get('/health', (req, res) => {
    res.json({ 
        status: 'ok', 
        message: '✅ السيرفر يعمل بشكل صحيح',
        timestamp: new Date().toISOString()
    });
});

// POST: إضافة طلب جديد
app.post('/api/orders', async (req, res) => {
    try {
        const {
            name, phone, email, package: pkg, price, goal,
            weight, height, work_nature, training_days, medical_conditions,
            image_body, image_payment, inbody_image, status
        } = req.body;

        // Validation
        if (!name || !phone || !pkg || !price) {
            return res.status(400).json({ error: 'البيانات المطلوبة غير مكتملة' });
        }

        // ✅ رفع الصور إلى Cloudinary (بدون تخزين في الذاكرة)
        let imageBodyUrl = null;
        let imagePaymentUrl = null;
        let inbodyImageUrl = null;

        if (image_body) {
            const base64Body = extractBase64(image_body);
            imageBodyUrl = await uploadImageToCloudinary(base64Body, 'body');
        }

        if (image_payment) {
            const base64Payment = extractBase64(image_payment);
            imagePaymentUrl = await uploadImageToCloudinary(base64Payment, 'payment');
        }

        if (inbody_image) {
            const base64Inbody = extractBase64(inbody_image);
            inbodyImageUrl = await uploadImageToCloudinary(base64Inbody, 'inbody');
        }

        // ✅ حفظ الروابط فقط في قاعدة البيانات
        const query = `
            INSERT INTO orders (
                name, phone, email, package, price, goal,
                weight, height, work_nature, training_days, medical_conditions,
                image_body_url, image_payment_url, inbody_image_url, status
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
            RETURNING id, name, phone, email, package, price, goal, weight, height,
                      work_nature, training_days, medical_conditions, status, 
                      created_at, updated_at
        `;

        const result = await pool.query(query, [
            name, phone, email || null, pkg, parseFloat(price) || 0, goal || null,
            weight ? parseFloat(weight) : null, height ? parseInt(height) : null, 
            work_nature || null, training_days || null, medical_conditions || 'لا توجد',
            imageBodyUrl, imagePaymentUrl, inbodyImageUrl, status || 'جديد'
        ]);

        const order = result.rows[0];
        console.log(`✅ تم حفظ الطلب رقم: ${order.id} من ${name}`);

        res.status(201).json({ 
            success: true, 
            message: '✅ تم استقبال طلبك بنجاح',
            order: order
        });
    } catch (err) {
        console.error('❌ خطأ في حفظ الطلب:', err.message);
        res.status(500).json({ error: 'خطأ في حفظ الطلب: ' + err.message });
    }
});

// GET: جميع الطلبات (محسّنة)
app.get('/api/orders', async (req, res) => {
    try {
        const { status, limit = 50, offset = 0 } = req.query;

        const safeLimit = Math.min(parseInt(limit) || 50, 100);  // ✅ تقليل من 1000 إلى 100
        const safeOffset = Math.max(parseInt(offset) || 0, 0);

        let query = `
            SELECT id, name, phone, email, package, price, goal,
                   weight, height, work_nature, training_days, medical_conditions,
                   image_body_url, image_payment_url, inbody_image_url,
                   status, created_at, updated_at
            FROM orders
        `;

        const params = [];
        let paramIndex = 1;

        if (status) {
            query += ` WHERE status = $${paramIndex}`;
            params.push(status);
            paramIndex++;
        }

        query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
        params.push(safeLimit, safeOffset);

        const result = await pool.query(query, params);
        
        console.log(`✅ تم جلب ${result.rows.length} طلب`);
        res.json(result.rows);
    } catch (err) {
        console.error('❌ خطأ في جلب الطلبات:', err.message);
        res.status(500).json({ error: 'خطأ في جلب الطلبات' });
    }
});

// GET: طلب واحد
app.get('/api/orders/:id', async (req, res) => {
    try {
        const { id } = req.params;
        
        if (isNaN(id)) {
            return res.status(400).json({ error: 'معرّف الطلب غير صحيح' });
        }

        const result = await pool.query(`
            SELECT id, name, phone, email, package, price, goal,
                   weight, height, work_nature, training_days, medical_conditions,
                   image_body_url, image_payment_url, inbody_image_url,
                   status, created_at, updated_at
            FROM orders WHERE id = $1
        `, [id]);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'الطلب غير موجود' });
        }

        res.json(result.rows[0]);
    } catch (err) {
        console.error('❌ خطأ في جلب الطلب:', err);
        res.status(500).json({ error: 'خطأ في جلب الطلب' });
    }
});

// PUT: تحديث حالة الطلب
app.put('/api/orders/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        if (!status) {
            return res.status(400).json({ error: 'الحالة مطلوبة' });
        }

        const validStatuses = ['جديد', 'معالج', 'مكتمل'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ error: 'حالة غير صحيحة' });
        }

        const result = await pool.query(
            'UPDATE orders SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
            [status, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'الطلب غير موجود' });
        }

        console.log(`✅ تم تحديث حالة الطلب رقم: ${id}`);
        res.json(result.rows[0]);
    } catch (err) {
        console.error('❌ خطأ في تحديث الطلب:', err);
        res.status(500).json({ error: 'خطأ في تحديث الطلب' });
    }
});

// DELETE: حذف طلب
app.delete('/api/orders/:id', async (req, res) => {
    try {
        const { id } = req.params;

        const checkResult = await pool.query('SELECT id FROM orders WHERE id = $1', [id]);
        if (checkResult.rows.length === 0) {
            return res.status(404).json({ error: 'الطلب غير موجود' });
        }

        await pool.query('DELETE FROM orders WHERE id = $1', [id]);
        
        console.log(`✅ تم حذف الطلب رقم: ${id}`);
        res.json({ success: true, message: '✅ تم حذف الطلب بنجاح' });
    } catch (err) {
        console.error('❌ خطأ في حذف الطلب:', err);
        res.status(500).json({ error: 'خطأ في حذف الطلب' });
    }
});

// GET: الإحصائيات
app.get('/api/stats', async (req, res) => {
    try {
        const totalOrders = await pool.query('SELECT COUNT(*) as count FROM orders');
        const totalRevenue = await pool.query('SELECT SUM(price) as sum FROM orders');
        const newOrders = await pool.query("SELECT COUNT(*) as count FROM orders WHERE status = 'جديد'");
        const processingOrders = await pool.query("SELECT COUNT(*) as count FROM orders WHERE status = 'معالج'");
        const completedOrders = await pool.query("SELECT COUNT(*) as count FROM orders WHERE status = 'مكتمل'");

        res.json({
            totalOrders: parseInt(totalOrders.rows[0].count),
            totalRevenue: parseFloat(totalRevenue.rows[0].sum) || 0,
            newOrders: parseInt(newOrders.rows[0].count),
            processingOrders: parseInt(processingOrders.rows[0].count),
            completedOrders: parseInt(completedOrders.rows[0].count)
        });
    } catch (err) {
        console.error('❌ خطأ في جلب الإحصائيات:', err);
        res.status(500).json({ error: 'خطأ في جلب الإحصائيات' });
    }
});

// معالجة الأخطاء
app.use((err, req, res, next) => {
    console.error('❌ خطأ عام:', err);
    res.status(500).json({ error: 'حدث خطأ في السيرفر' });
});

module.exports = app;

if (require.main === module) {
    const PORT = process.env.PORT || 5000;
    app.listen(PORT, () => {
        console.log(`✅ السيرفر يعمل على المنفذ ${PORT}`);
    });
}