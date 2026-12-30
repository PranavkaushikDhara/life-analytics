import {dispatch} from '../server/runtime.js';
export const GET=request=>dispatch('bankCron',request);
