import React,{useEffect,useId,useState} from 'react';
import {api,today} from './api';
import {Button,ErrorBox,Resource,useResource} from './ui';

const vehicleName = vehicle => [vehicle.brand, vehicle.model, vehicle.plate_number].filter(Boolean).join(' · ');
const pageSize = 30;

export function normalizeMakeQuery(query){
 const trimmed=query.trim();
 return /^б(?:м(?:в)?)?$/i.test(trimmed)?'BMW':trimmed;
}

export function VehiclePicker({value,onChange,label='Автомобиль',clientId,disabled=false}){
 const lookup=useResource(()=>value?api('/vehicles/'+value):Promise.resolve(null),[value]);
 const selected=lookup.data?.id===Number(value)?lookup.data:null;
 return <SearchPicker label={label} value={value} selectedLabel={selected?vehicleName(selected):''}
  placeholder={disabled?'Сначала выберите клиента':'Марка, модель, госномер или VIN'}
  disabled={disabled} pageSize={pageSize} onPick={vehicle=>onChange(vehicle?.id||'')}
  load={(q,offset)=>{
   const params=new URLSearchParams({q:normalizeMakeQuery(q),offset,limit:pageSize+1});
   if(clientId)params.set('client_user_id',clientId);
   return api('/vehicles?'+params).then(rows=>rows.map(vehicle=>({...vehicle,name:vehicleName(vehicle)})));
  }}/>;
}

export function SearchPicker({value,selectedLabel,label,placeholder,disabled=false,pageSize,onPick,load}){
 const id=useId();
 const [chosen,setChosen]=useState(null);
 const [query,setQuery]=useState('');
 const [offset,setOffset]=useState(0);
 const [open,setOpen]=useState(false);
 const [debounced,setDebounced]=useState('');
 useEffect(()=>{
  const timer=setTimeout(()=>setDebounced(query),250);
  return ()=>clearTimeout(timer);
 },[query]);
 const current=chosen?.id===value?chosen.name:selectedLabel;
 const resource=useResource(()=>open&&!disabled?load(debounced,offset):Promise.resolve([]),
  [open,disabled,debounced,offset]);
 function close(){
  setOpen(false);
  setQuery('');
  setOffset(0);
 }
 function choose(vehicle){
  setChosen(vehicle);
  onPick(vehicle);
  close();
 }
 return <div className="field vehicle-picker" onBlur={event=>{
  if(!event.currentTarget.contains(event.relatedTarget))close();
 }}>
  <label htmlFor={id}>{label}</label>
  <input id={id} role="combobox" aria-expanded={open&&!disabled}
   aria-controls={open&&!disabled?id+'-options':undefined} aria-autocomplete="list"
   autoComplete="off" disabled={disabled} required
   placeholder={placeholder}
   value={open&&query?query:current||''}
   onFocus={()=>setOpen(true)} onClick={()=>setOpen(true)}
   onChange={event=>{
    setOpen(true);
    setQuery(event.target.value);
    setOffset(0);
    onPick(null);
   }}
   onKeyDown={event=>{
    if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();close();}
    if(event.key==='Enter'&&open){event.preventDefault();event.currentTarget.parentElement.querySelector('[role=option]')?.click();}
    if(event.key==='ArrowDown'){event.preventDefault();setOpen(true);event.currentTarget.parentElement.querySelector('[role=option]')?.focus();}
   }}/>
  {open&&!disabled&&<div className="vehicle-options" id={id+'-options'}>
   {query!==debounced?<p role="status">Ищем…</p>:<Resource resource={resource}>{rows=><>
    <div role="listbox" aria-label={label}>
     {(pageSize?rows.slice(0,pageSize):rows).map(vehicle=><button type="button" role="option"
       aria-selected={vehicle.id===value} key={vehicle.id}
       onMouseDown={event=>event.preventDefault()} onClick={()=>choose(vehicle)}>
       {vehicle.name}
     </button>)}
    </div>
    {!rows.length&&<p role="status">Ничего не найдено.</p>}
    {pageSize&&(offset>0||rows.length>pageSize)?<div className="picker-actions">
     {offset>0&&<Button type="button" onClick={()=>setOffset(offset-pageSize)}>Назад</Button>}
     {rows.length>pageSize&&<Button type="button" onClick={()=>setOffset(offset+pageSize)}>Далее</Button>}
    </div>:null}
   </>}</Resource>}
  </div>}
 </div>;
}

const dayKey=date=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
const stateLabel={green:'Свободно',yellow:'Частично занято',red:'Нет подходящего времени'};
export function BookingCalendar({master,selected,appointmentId,day,setDay,setAvailability,onMonthChange,retry}){
 const [month,setMonth]=useState(()=>new Date(day.slice(0,7)+'-01T12:00:00'));
 const start=dayKey(month);
 const days=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
 const ready=!!master&&(!!appointmentId||selected.length>0);
 const calendar=useResource(()=>{
  if(!ready)return Promise.resolve([]);
  const q=new URLSearchParams({day:start,days,master_user_id:master});
  selected.forEach(id=>q.append('service_ids',id));
  const path=appointmentId?`/appointments/${appointmentId}/reschedule-calendar`:'/appointments/availability-calendar';
  return api(path+'?'+q);
 },[start,master,selected.join(','),appointmentId,retry]);
 useEffect(()=>{
  if(!ready){setAvailability({rows:[],loading:false,error:null});return;}
  setAvailability({rows:calendar.data?.find(row=>row.day===day)?.slots||[],loading:calendar.loading,error:calendar.error});
 },[ready,calendar.data,calendar.error,calendar.loading,day,setAvailability]);
 useEffect(()=>{
  if(!ready)return;
  const reload=calendar.reload;
  const refresh=()=>{if(!document.hidden)reload();};
  const timer=setInterval(refresh,20000);
  window.addEventListener('focus',refresh);
  return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);};
 },[ready,start,master,selected.join(','),appointmentId]);
 const stateByDay=new Map((calendar.data||[]).map(row=>[row.day,row.state]));
 return <section className="booking-calendar" aria-label="Календарь записи">
  <div className="calendar-toolbar"><Button type="button" aria-label="Предыдущий месяц" disabled={start.slice(0,7)<=today().slice(0,7)}
   onClick={()=>{setMonth(new Date(month.getFullYear(),month.getMonth()-1,1));onMonthChange();}}>‹</Button>
   <strong>{month.toLocaleDateString('ru-RU',{month:'long',year:'numeric'})}</strong>
   <Button type="button" aria-label="Следующий месяц" onClick={()=>{setMonth(new Date(month.getFullYear(),month.getMonth()+1,1));onMonthChange();}}>›</Button></div>
  <div className="calendar-grid">{['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d=><span key={d}>{d}</span>)}
   {Array.from({length:(month.getDay()+6)%7},(_,i)=><span key={'blank'+i}/>)}
   {Array.from({length:days},(_,i)=>{
    const date=start.slice(0,8)+String(i+1).padStart(2,'0');
    const state=stateByDay.get(date);
    return <button type="button" key={date} data-state={state} aria-pressed={day===date}
     aria-label={date+(state?', '+stateLabel[state]:'')} disabled={!state||calendar.loading||date<today()}
     onClick={()=>setDay(date)}>{i+1}</button>;
   })}
  </div>
  <small>Зелёный — свободно · Жёлтый — частично занято · Красный — нет подходящего времени</small>
 </section>;
}
