import path from 'path'
import express from 'express'
import cookieParser from 'cookie-parser'
import productRoutes from './routs/productRoutes.js'
import orderRoutes from './routs/orderRoutes.js'
import {notFound,errorHandler} from './middleware/errorMiddleware.js'
import userRoutes from './routs/userRoutes.js'
import uploadRoutes from './routs/uploadRoutes.js'

export function createApp() {
  const app = express()

  // body parser middleware
  app.use(express.json());
  app.use(express.urlencoded({extended:true}));
  // cookie parser middleware
  app.use(cookieParser());

  app.use('/api/products', productRoutes)
  app.use('/api/users', userRoutes)
  app.use('/api/orders', orderRoutes)
  app.use('/api/upload', uploadRoutes)
  app.get('/api/config/paypal',(req,res)=>res.send({clientId:process.env.PAYPAL_CLIENT_ID}))

  app.use('/uploads', express.static(path.resolve('uploads')));
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve('frontend/build')));

    app.get(/(.*)/, (req, res) =>
      res.sendFile(path.resolve('frontend/build/index.html'))
    );
  } else {
    app.get('/', (req, res) => {
      res.send('API is running....');
    });
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
