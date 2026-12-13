import { describe, expect, it } from 'vitest';
import { predictionPayload, validatePrediction } from './forms';

const valid={N:'90',P:'42',K:'43',temperature:'23',humidity:'78',ph:'6.5',rainfall:'200',state:'Telangana',district:'Warangal',village:'Example',land_area:'2.5',soil_type:'Red',irrigation_type:'Rainfed',season:'Kharif',previous_crop:'maize'};

describe('recommendation form contract',()=>{
  it('accepts in-range measured model inputs',()=>expect(validatePrediction(valid)).toEqual({valid:true,errors:[]}));
  it('rejects missing, nonnumeric, and out-of-range model values',()=>{
    expect(validatePrediction({...valid,N:''}).valid).toBe(false);
    expect(validatePrediction({...valid,humidity:'101'}).errors).toContain('humidity');
    expect(validatePrediction({...valid,ph:'NaN'}).errors).toContain('ph');
  });
  it('sends numeric model values and only non-empty optional context',()=>{
    const body=predictionPayload({...valid,village:' ',land_area:''});
    expect(body).toMatchObject({N:90,P:42,K:43,temperature:23,humidity:78,ph:6.5,rainfall:200,state:'Telangana',district:'Warangal'});
    expect(body).not.toHaveProperty('village');
    expect(body).not.toHaveProperty('land_area');
  });
});
