import {dispatch} from '../server/runtime.js';
export const GET=request=>dispatch('bankGet',request);
export const POST=request=>dispatch('bankPost',request);
