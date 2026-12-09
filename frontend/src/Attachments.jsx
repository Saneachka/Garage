import React,{useRef,useState} from 'react';
import {api,dateTime} from './api';
import {Button,ErrorBox,Resource,useResource} from './ui';

const formats = new Set(['pdf','txt','docx','png','jpg','jpeg']);

export default function Attachments({type,id,user}){
 const resource=useResource(()=>api(`/${type}/${id}/files`),[type,id]);
 const [files,setFiles]=useState([]),[error,setError]=useState(null);
 const [busy,setBusy]=useState(false),[dragging,setDragging]=useState(false);
 const input=useRef(null);
 const allowed=user.role==='admin'||(type==='diagnostics'&&user.role==='master');

 function queue(incoming){
  if(busy)return;
  const picked=Array.from(incoming);
  const invalid=picked.find(file=>!formats.has(file.name.split('.').at(-1).toLowerCase())||!file.name.includes('.'));
  if(invalid){setError(`Формат файла «${invalid.name}» не поддерживается.`);return;}
  if(picked.some(file=>file.size>50*1024*1024)){setError('Максимальный размер файла — 50 МБ.');return;}
  if(files.length+picked.length+(resource.data?.length||0)>10){setError('Можно приложить не более 10 файлов.');return;}
  setError(null);
  setFiles([...files,...picked]);
 }

 async function upload(){
  if(!files.length||busy)return;
  setBusy(true);setError(null);
  try{
   const body=new FormData();
   files.forEach(file=>body.append('files',file));
   const response=await fetch(`/api/${type}/${id}/files`,{method:'POST',credentials:'same-origin',body});
   if(!response.ok){
    const data=await response.json().catch(()=>null);
    throw Error(typeof data?.detail==='string'?data.detail:'Не удалось загрузить файлы.');
   }
   setFiles([]);
   resource.reload();
  }catch(e){setError(e);}finally{setBusy(false);}
 }

 return <section className="attachments"><h3>Файлы</h3>
  <Resource resource={resource}>{rows=>rows.length?<ul>{rows.map(f=><li key={f.id}>
   <a href={`/api/files/${f.id}`} target="_blank" rel="noreferrer">{f.filename}</a>
   <small> · {Math.ceil(f.size/1024)} КБ · {dateTime(f.created_at)}</small>
  </li>)}</ul>:<p className="muted">Файлы не приложены.</p>}</Resource>
  {allowed&&<>
   <input ref={input} hidden type="file" multiple accept={[...formats].map(ext=>'.'+ext).join(',')}
    onChange={e=>{queue(e.target.files);e.target.value='';}}/>
   <button type="button" className={`file-drop ${dragging?'dragging':''}`} disabled={busy}
     onClick={()=>input.current.click()}
     onDragOver={e=>{e.preventDefault();setDragging(true);}} onDragLeave={()=>setDragging(false)}
     onDrop={e=>{e.preventDefault();setDragging(false);queue(e.dataTransfer.files);}}>
    Перетащите файлы сюда или выберите их<br/><small>PDF, TXT, DOCX, PNG, JPG, JPEG</small>
   </button>
   {files.length>0&&<><ul>{files.map((file,i)=><li key={i}>{file.name} <Button type="button" kind="secondary"
    disabled={busy} onClick={()=>setFiles(files.filter((_,index)=>index!==i))}>Убрать</Button></li>)}</ul>
    <Button type="button" loading={busy} onClick={upload}>Загрузить выбранные файлы</Button></>}
   <ErrorBox error={error}/>
  </>}
 </section>;
}
