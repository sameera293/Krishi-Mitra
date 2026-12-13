export function notFound(req,res){res.status(404).json({error:'Route not found'})}
export function errors(err,req,res,next){
  const status=Number.isInteger(err.status)&&err.status>=400&&err.status<500?err.status:(Number.isInteger(err.statusCode)&&err.statusCode>=400&&err.statusCode<500?err.statusCode:500);
  if(status>=500)console.error('Unhandled API error');
  const message=status===413?'Request body is too large':status===400?'Malformed request':status>=500?'Service temporarily unavailable':err.message||'Request failed';
  res.status(status).json({error:message});
}
