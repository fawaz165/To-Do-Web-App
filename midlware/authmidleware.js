import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../config/auth.js';

const requireAuth = (req,res,next)=>{
  const token = req.cookies.jwt;

  if(token){
    jwt.verify(token,JWT_SECRET,(err,decodedToken)=>{
      if(err){
        console.log(err.message);
        res.redirect('/login')
      }else{
        next()
      }
    })
}else{
  res.redirect('/login')
  }
}
export default requireAuth;