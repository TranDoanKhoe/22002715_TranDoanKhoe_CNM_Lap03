const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { dynamoDB, s3, tableName, s3BucketName } = require('../config/aws');


const upload = multer({
    storage: multer.memoryStorage(),
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|gif/;
        const extname = allowedTypes.test(
            path.extname(file.originalname).toLowerCase(),
        );
        const mimetype = allowedTypes.test(file.mimetype);

        if (mimetype && extname) {
            return cb(null, true);
        } else {
            cb(new Error('Chỉ chấp nhận file ảnh (jpg, jpeg, png, gif)'));
        }
    },
});

router.get('/', async (req, res) => {
    try {
        const params = {
            TableName: tableName,
        };

        const data = await dynamoDB.scan(params).promise();
        res.render('index', {
            title: 'Danh sách Sản phẩm',
            products: data.Items || [],
        });
    } catch (error) {
        console.error('Error fetching products:', error);
        res.status(500).send('Lỗi khi lấy danh sách sản phẩm');
    }
});

router.get('/new', (req, res) => {
    res.render('new', { title: 'Thêm Sản phẩm mới' });
});


router.post('/', upload.single('image'), async (req, res) => {
    try {
      
        const { name, price, quantity } = req.body;
        const id = uuidv4(); // Tạo UUID cho sản phẩm

        let url_image = null;
        if (req.file) {
            // Upload ảnh lên S3
            const fileKey = `products/${id}-${Date.now()}${path.extname(req.file.originalname)}`;
            const s3Params = {
                Bucket: s3BucketName,
                Key: fileKey,
                Body: req.file.buffer,
                ContentType: req.file.mimetype,
            };

            const s3Result = await s3.upload(s3Params).promise();
            url_image = s3Result.Location; // URL công khai từ S3
        }

        const params = {
            TableName: tableName,
            Item: {
                id: id, // Đảm bảo sử dụng UUID đã tạo
                name: name,
                price: parseFloat(price),
                quantity: parseInt(quantity),
                url_image: url_image, // Lưu URL từ S3 vào url_image
            },
        };

        console.log('Creating product with params:', params); // Debug log

        await dynamoDB.put(params).promise();
        res.redirect('/products');
    } catch (error) {
        console.error('Error creating product:', error);
        res.status(500).send('Lỗi khi tạo sản phẩm: ' + error.message);
    }
});


router.get('/:id', async (req, res) => {
    try {
        const params = {
            TableName: tableName,
            Key: {
                id: req.params.id,
            },
        };

        const data = await dynamoDB.get(params).promise();

        if (!data.Item) {
            return res.status(404).send('Không tìm thấy sản phẩm');
        }

        res.render('show', {
            title: 'Chi tiết Sản phẩm',
            product: data.Item,
        });
    } catch (error) {
        console.error('Error fetching product:', error);
        res.status(500).send('Lỗi khi lấy thông tin sản phẩm');
    }
});


router.get('/:id/edit', async (req, res) => {
    try {
        const params = {
            TableName: tableName,
            Key: {
                id: req.params.id,
            },
        };

        const data = await dynamoDB.get(params).promise();

        if (!data.Item) {
            return res.status(404).send('Không tìm thấy sản phẩm');
        }

        res.render('edit', {
            title: 'Sửa thông tin Sản phẩm',
            product: data.Item,
        });
    } catch (error) {
        console.error('Error fetching product:', error);
        res.status(500).send('Lỗi khi lấy thông tin sản phẩm');
    }
});

router.put('/:id', upload.single('image'), async (req, res) => {
    try {
        const { name, price, quantity } = req.body;

        const getParams = {
            TableName: tableName,
            Key: {
                id: req.params.id,
            },
        };
        const currentData = await dynamoDB.get(getParams).promise();

        let url_image = currentData.Item?.url_image || null;

        // Nếu có upload ảnh mới
        if (req.file) {
            // Xóa ảnh cũ trên S3 nếu có
            if (url_image && url_image.includes('amazonaws.com')) {
                try {
                    const oldKey = url_image.split('.com/')[1];
                    await s3
                        .deleteObject({
                            Bucket: s3BucketName,
                            Key: oldKey,
                        })
                        .promise();
                } catch (err) {
                    console.error('Error deleting old image from S3:', err);
                }
            }

            // Upload ảnh mới lên S3
            const fileKey = `products/${req.params.id}-${Date.now()}${path.extname(req.file.originalname)}`;
            const s3Params = {
                Bucket: s3BucketName,
                Key: fileKey,
                Body: req.file.buffer,
                ContentType: req.file.mimetype,
            };

            const s3Result = await s3.upload(s3Params).promise();
            url_image = s3Result.Location; // URL từ S3
        }

        const params = {
            TableName: tableName,
            Key: {
                id: req.params.id,
            },
            UpdateExpression:
                'set #name = :name, price = :price, quantity = :quantity, url_image = :url_image',
            ExpressionAttributeNames: {
                '#name': 'name',
            },
            ExpressionAttributeValues: {
                ':name': name,
                ':price': parseFloat(price),
                ':quantity': parseInt(quantity),
                ':url_image': url_image,
            },
        };

        await dynamoDB.update(params).promise();
        res.redirect(`/products/${req.params.id}`);
    } catch (error) {
        console.error('Error updating product:', error);
        res.status(500).send('Lỗi khi cập nhật sản phẩm: ' + error.message);
    }
});


router.delete('/:id', async (req, res) => {
    try {
        
        const getParams = {
            TableName: tableName,
            Key: {
                id: req.params.id,
            },
        };
        const data = await dynamoDB.get(getParams).promise();

     
        if (
            data.Item?.url_image &&
            data.Item.url_image.includes('amazonaws.com')
        ) {
            try {
                const s3Key = data.Item.url_image.split('.com/')[1];
                await s3
                    .deleteObject({
                        Bucket: s3BucketName,
                        Key: s3Key,
                    })
                    .promise();
            } catch (err) {
                console.error('Error deleting image from S3:', err);
            }
        }

        // Xóa sản phẩm khỏi DynamoDB
        const deleteParams = {
            TableName: tableName,
            Key: {
                id: req.params.id,
            },
        };

        await dynamoDB.delete(deleteParams).promise();
        res.redirect('/products');
    } catch (error) {
        console.error('Error deleting product:', error);
        res.status(500).send('Lỗi khi xóa sản phẩm');
    }
});

module.exports = router;
