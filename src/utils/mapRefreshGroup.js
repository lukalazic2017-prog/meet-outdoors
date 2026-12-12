// Coalesce realtime events independently for each map data group.
export function createMapRefreshGroup(load, {signal, delay=350, onError=()=>{}, scheduleTimer=setTimeout, cancelTimer=clearTimeout}){
  let timer, running=false, pending=false, disposed=false;
  const stopped=()=>disposed||signal.aborted;
  function clear(){
    if(timer!==undefined){cancelTimer(timer);timer=undefined;}
  }
  async function run(){
    if(stopped())return;
    clear();
    if(running){pending=true;return;}
    running=true;
    try{await load(signal);}
    catch(error){if(!stopped())onError(error);}
    finally{
      running=false;
      if(pending&&!stopped()){pending=false;schedule();}
    }
  }
  function schedule(){
    if(stopped())return;
    clear();
    if(running){pending=true;return;}
    timer=scheduleTimer(()=>{timer=undefined;void run();},delay);
  }
  function dispose(){disposed=true;pending=false;clear();}
  return {run,schedule,dispose};
}
