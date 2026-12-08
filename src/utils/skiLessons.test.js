import {skiLessonPayload,skiRequestTitle} from "./skiLessons";
test("ski schedule validates selected days and a valid time range",()=>{
 expect(skiLessonPayload({days:[7,1,1],start:"09:00",end:"12:00"})).toMatchObject({days:[1,7],start:"09:00",end:"12:00"});
 expect(()=>skiLessonPayload({days:[1],start:"12:00",end:"09:00"})).toThrow();
 expect(()=>skiLessonPayload({days:[8],start:"09:00",end:"12:00"})).toThrow();
 expect(skiLessonPayload({days:[],start:"09:00",end:"12:00"})).toMatchObject({days:[],start:"",end:""});
});
test("request records ski preferences in the existing public demand activity",()=>{
 expect(skiRequestTitle({skiDiscipline:"snowboarding",skiAudience:"children",skiLevel:"beginner",skiFormat:"group",skiSessions:"4",skiDuration:"60"})).toBe("Snowboard časovi · Grupni · Deca · Početnici · 4 časova · 60 min po času");
});
