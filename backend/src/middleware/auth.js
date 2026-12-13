import jwt from 'jsonwebtoken';
import { query } from '../db.js';

export function authenticate(req, res, next, dbQuery = query) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Session expired or invalid' });
  }
  Promise.resolve(dbQuery('SELECT id,role,is_active FROM users WHERE id=$1', [claims.id]))
    .then(result => {
      const account = result.rows[0];
      if (!account || account.is_active === false) return res.status(401).json({ error: 'Session expired or invalid' });
      req.user = { id: account.id, role: account.role };
      return next();
    })
    .catch(next);
}

export const allowRoles=(...roles)=>(req,res,next)=>roles.includes(req.user?.role)?next():res.status(403).json({error:'You do not have permission to access this resource'});
