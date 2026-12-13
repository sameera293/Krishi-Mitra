export const REQUIRED_PREDICTION_FIELDS = ['N','P','K','temperature','humidity','ph','rainfall'];
const RANGES = { N:[0,300], P:[0,300], K:[0,300], temperature:[-10,60], humidity:[0,100], ph:[0,14], rainfall:[0,5000] };

export function validatePrediction(values) {
  const errors=[];
  for (const key of REQUIRED_PREDICTION_FIELDS) {
    if (values[key] === '' || values[key] === null || values[key] === undefined) { errors.push(key); continue; }
    const n=Number(values[key]), [min,max]=RANGES[key];
    if (!Number.isFinite(n)||n<min||n>max) errors.push(key);
  }
  if (values.land_area !== '' && values.land_area !== undefined && values.land_area !== null) {
    const area=Number(values.land_area); if(!Number.isFinite(area)||area<0.000001||area>100000)errors.push('land_area');
  }
  return {valid:errors.length===0,errors};
}

export function predictionPayload(values) {
  const body={};
  for(const key of REQUIRED_PREDICTION_FIELDS) body[key]=Number(values[key]);
  for(const key of ['state','district','village','soil_type','irrigation_type','season','previous_crop']) if(typeof values[key]==='string'&&values[key].trim()) body[key]=values[key].trim();
  if(values.land_area!==''&&values.land_area!==undefined&&values.land_area!==null)body.land_area=Number(values.land_area);
  return body;
}
