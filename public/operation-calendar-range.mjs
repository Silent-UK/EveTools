const day=86400000;
// Day keys represent calendar dates in the selected display timezone.
export function fourWeekRange(todayKey,weeksOffset=0){
 const today=Date.parse(todayKey+'T00:00:00Z');
 if(!Number.isFinite(today)||!Number.isInteger(weeksOffset))throw Error('Invalid calendar date window');
 const monday=today-((new Date(today).getUTCDay()+6)%7)*day+weeksOffset*7*day;
 return {start:monday,end:monday+28*day,days:Array.from({length:28},(_,i)=>new Date(monday+i*day).toISOString().slice(0,10))};
}
