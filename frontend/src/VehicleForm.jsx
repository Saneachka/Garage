import React,{useState} from 'react';
import {SearchPicker,normalizeMakeQuery} from './BookingControls';
import {api} from './api';
import {Field,Modal,Button,ErrorBox,useSubmit,useResource,Resource} from './ui';
const vinFormatMessage = 'VIN: 17 символов, все буквы в верхнем регистре, без I, O и Q';

export default function VehicleForm({initial={},user,onClose,onSave}){
 const [values,setValues]=useState({brand:initial.brand||'',model:initial.model||'',vin:initial.vin||'',plate_number:initial.plate_number||'',production_year:initial.production_year||'',client_user_id:''});
 const [makeId,setMakeId]=useState(null);
 const clients=useResource(()=>user.role==='admin'&&!initial.id?api('/users?role=client'):Promise.resolve([]),[user.role]);
 const loadMakes=query=>{
  return api('/vehicles/catalog/makes?'+new URLSearchParams({q:normalizeMakeQuery(query)}));
 };
 async function loadModels(query){
  const id=makeId||(await loadMakes(values.brand)).find(make=>make.name.toLowerCase()===values.brand.toLowerCase())?.id;
  if(!id)return [];
  const models=await api(`/vehicles/catalog/makes/${id}/models`);
  return models.filter(name=>name.toLowerCase().includes(query.trim().toLowerCase())).map(name=>({id:name,name}));
 }
 const vinError=values.vin&&(!/^[A-HJ-NPR-Z0-9]{17}$/.test(values.vin)||!/[A-Z]/.test(values.vin))
  ? vinFormatMessage : '';
 const submit=useSubmit(async()=>{if(!values.brand||!values.model)throw Error('Выберите марку и модель из справочника.');if(values.plate_number&&!/^[АВЕКМНОРСТУХ][0-9]{3}[АВЕКМНОРСТУХ]{2}[0-9]{2,3}$/.test(values.plate_number))throw Error('Госномер: А123ВС77 или А123ВС777, только кириллица.');
 if(values.production_year&&(!Number.isInteger(Number(values.production_year))||Number(values.production_year)<1900||Number(values.production_year)>new Date().getFullYear()))throw Error('Проверьте год выпуска.');
 const {client_user_id,...vehicleValues}=values;await onSave({...vehicleValues,production_year:values.production_year?Number(values.production_year):null,vin:values.vin||null,plate_number:values.plate_number||null,...(user.role==='admin'&&!initial.id?{client_user_id:Number(values.client_user_id)}:{})});onClose();},{notify:false});
 const vinMessage=vinError||((submit.error?.status===422&&submit.error.message.includes(vinFormatMessage))?vinFormatMessage:"");
 const field=name=>({value:values[name],onChange:e=>setValues(v=>({...v,[name]:e.target.value}))});
 return <Modal title={initial.id?'Изменить автомобиль':'Новый автомобиль'} onClose={onClose}><form onSubmit={event=>{if(vinError){event.preventDefault();return;}submit.run(event);}}><SearchPicker label="Марка" placeholder="Начните вводить марку" value={values.brand}
 selectedLabel={values.brand} load={async query=>(await loadMakes(query)).map(make=>({...make,id:make.name,makeId:make.id}))}
 onPick={make=>{setMakeId(make?.makeId||null);setValues(v=>({...v,brand:make?.name||'',model:make?.name===v.brand?v.model:''}));}}/>
 <SearchPicker key={values.brand} label="Модель" placeholder="Начните вводить модель" value={values.model}
 selectedLabel={values.model} load={loadModels} disabled={!values.brand}
 onPick={model=>setValues(v=>({...v,model:model?.name||''}))}/>{user.role==='admin'&&!initial.id&&<Resource resource={clients}>{rows=><Field label="Клиент"><select required {...field('client_user_id')}><option value="">Выберите клиента</option>{rows.map(c=><option key={c.id} value={c.id}>{c.full_name}</option>)}</select></Field>}</Resource>}<Field label="Госномер" maxLength={20} {...field('plate_number')}/><Field label="Год выпуска" type="number" min={1900} max={new Date().getFullYear()} {...field('production_year')}/><Field label="VIN · 17 символов" aria-invalid={Boolean(vinMessage)} {...field('vin')}/><ErrorBox error={vinMessage}/>{!vinMessage&&<ErrorBox error={submit.error}/>}<div className="form-actions"><Button type="button" kind="secondary" onClick={onClose}>Отмена</Button><Button loading={submit.busy} disabled={Boolean(vinError)||!values.brand||!values.model}>Сохранить</Button></div></form></Modal>;
}
