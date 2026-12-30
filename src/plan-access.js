// The operator's tenant plan is the single source of truth.
export const isPremiumPlan = plan => plan === 'premium' || plan === 'premium_coupon';
export const BASIC_EXTENSIONS = ['stl', 'step', 'stp'];
export const modelExtension = filename => String(filename || '').split(/[?#]/)[0].match(/\.([^.]+)$/)?.[1]?.toLowerCase() || '';
export const isBasicModel = filename => BASIC_EXTENSIONS.includes(modelExtension(filename));
export const PREMIUM_REQUIRED = '프리미엄 요금제 기능입니다.';
