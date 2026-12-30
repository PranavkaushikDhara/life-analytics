import {dispatch} from '../server/runtime.js';
export const GET=request=>dispatch('dashboardGet',request);
export const PUT=request=>dispatch('dashboardPut',request);
