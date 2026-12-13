import { z } from 'zod';

const finite = (min, max) => z.number().finite().min(min).max(max);
const optionalLandArea = z.preprocess(
  value => value === '' || value === null || value === undefined ? undefined : (typeof value === 'string' ? Number(value) : value),
  finite(0.000001, 100000).optional(),
);

export const registration = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(128),
  role: z.literal('farmer').default('farmer'),
  preferredLanguage: z.string().trim().min(2).max(10).default('en'),
}).strict();

export const login = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
}).strict();

export const profile = z.object({
  state: z.string().trim().max(100).optional(),
  district: z.string().trim().max(100).optional(),
  village: z.string().trim().max(100).optional(),
  land_area: optionalLandArea,
  soil_type: z.string().trim().max(100).optional(),
  irrigation_type: z.string().trim().max(100).optional(),
}).strict();

export const soilRecord = z.object({
  N: finite(0, 300),
  P: finite(0, 300),
  K: finite(0, 300),
  ph: finite(0, 14),
}).strict();

export const prediction = z.object({
  N: finite(0, 300), P: finite(0, 300), K: finite(0, 300),
  temperature: finite(-10, 60), humidity: finite(0, 100),
  ph: finite(0, 14), rainfall: finite(0, 5000),
  state: z.string().trim().max(100).optional(),
  district: z.string().trim().max(100).optional(),
  village: z.string().trim().max(100).optional(),
  land_area: optionalLandArea,
  soil_type: z.string().trim().max(100).optional(),
  irrigation_type: z.string().trim().max(100).optional(),
  season: z.string().trim().max(50).optional(),
  previous_crop: z.string().trim().max(100).optional(),
}).strict();

export const expertReview = z.object({
  recommendationId: z.string().uuid(),
  comments: z.string().trim().min(5).max(5000),
}).strict();

export const cropInput = z.object({
  crop_name: z.string().trim().min(1).max(100),
  scientific_name: z.string().trim().max(150).nullable().optional(),
  season: z.string().trim().max(100).nullable().optional(),
  soil_requirements: z.record(z.unknown()).optional(),
  water_requirements: z.string().trim().max(500).nullable().optional(),
  growth_duration_days: z.number().int().positive().max(2000).nullable().optional(),
}).strict();

export const cropUpdate = cropInput.partial();

export const adminUserUpdate = z.object({
  role: z.enum(['farmer', 'expert', 'admin']).optional(),
  is_active: z.boolean().optional(),
}).strict().refine(value => value.role !== undefined || value.is_active !== undefined, {
  message: 'At least one account field must be provided',
});

const guideSections = {
  en: ['Introduction', 'Why it is important', 'Practical steps', 'Example', 'Common mistakes', 'Precautions', 'Key takeaways', 'References'],
  hi: ['परिचय', 'यह क्यों ज़रूरी है', 'काम के कदम', 'उदाहरण', 'आम गलतियाँ', 'सावधानियाँ', 'याद रखने योग्य बातें', 'स्रोत'],
  te: ['పరిచయం', 'ఇది ఎందుకు ముఖ్యం', 'ఆచరణలో చేయాల్సినవి', 'ఉదాహరణ', 'సాధారణ తప్పులు', 'జాగ్రత్తలు', 'గుర్తుంచుకోవాల్సినవి', 'మూలాలు'],
};

const adminGuideFields = z.object({
  translation_key: z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string().trim().min(2).max(160),
  content: z.string().trim().min(500).max(30000),
  category: z.string().trim().min(2).max(80),
  language: z.enum(['en', 'hi', 'te']),
}).strict();

export const adminGuideInput = adminGuideFields.superRefine((value, context) => {
  for (const section of guideSections[value.language]) {
    if (!value.content.includes(`## ${section}`)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['content'], message: `Missing article section: ${section}` });
    }
  }
});

export const adminGuideUpdate = adminGuideFields.partial().superRefine((value, context) => {
  if (Object.keys(value).length === 0) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'At least one guide field must be provided' });
  }
  if (value.language !== undefined && value.content === undefined) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['content'], message: 'Content is required when changing guide language' });
  }
  if (value.content !== undefined && value.language === undefined) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['language'], message: 'Language is required when updating content' });
  }
  if (value.content !== undefined && value.language !== undefined) {
    for (const section of guideSections[value.language]) {
      if (!value.content.includes(`## ${section}`)) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ['content'], message: `Missing article section: ${section}` });
      }
    }
  }
});

export const mlPrediction = z.object({
  recommended_crop: z.string().trim().min(1).max(100),
  confidence: finite(0, 1),
  alternatives: z.array(z.object({
    crop: z.string().trim().min(1).max(100),
    score: finite(0, 1),
  }).strict()).length(3),
  explanation: z.record(z.unknown()),
}).strict().superRefine((value, ctx) => {
  if (value.alternatives[0]?.crop !== value.recommended_crop) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['alternatives', 0, 'crop'], message: 'Top alternative must match recommended_crop' });
  }
});

export function validate(schema, source = 'body') {
  return (req, res, next) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Please check the submitted information',
        details: parsed.error.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message })),
      });
    }
    req[source] = parsed.data;
    return next();
  };
}
