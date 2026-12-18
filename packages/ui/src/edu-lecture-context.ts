import {createContext} from 'react';
/** Provided only by Resistor Edu; shared Industry dialogs have no course action. */
export const EduLectureContext=createContext<null|(()=>void)>(null);
