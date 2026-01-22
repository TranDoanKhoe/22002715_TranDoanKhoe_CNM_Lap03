require('dotenv').config();
const AWS = require('aws-sdk');

// Cấu hình AWS SDK
AWS.config.update({
    region: process.env.AWS_REGION || 'ap-southeast-2',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
});

// Khởi tạo DynamoDB Client
const dynamoDB = new AWS.DynamoDB.DocumentClient();

// Khởi tạo S3 Client
const s3 = new AWS.S3();

module.exports = {
    dynamoDB,
    s3,
    tableName: process.env.DYNAMODB_TABLE_NAME || 'Products',
    s3BucketName: process.env.S3_BUCKET_NAME || 'doankhoe-images',
};
