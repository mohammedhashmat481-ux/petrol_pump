import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '5050', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwt: {
    secret: process.env.JWT_SECRET || 'super_secret_petrol_pump_jwt_token_key_2026_kolkata',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  },
  database: {
    url: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5436/petrol_pump_db?schema=public'
  },
  business: {
    timezone: process.env.DEFAULT_TIMEZONE || 'Asia/Kolkata',
    currency: process.env.DEFAULT_CURRENCY || 'INR'
  }
};
