import React,{useEffect,useRef,useState} from 'react';
import {LayoutDashboard,CalendarDays,Car,Wrench,ClipboardList,Activity,Users,LogOut,ArrowUpRight,ArrowRight,Plus,Menu,ShieldCheck,Clock3,Check,UserRound} from 'lucide-react';
import About from './About';
import {api,money,dateTime,today,labels} from './api';
import {Button,ErrorBox,Empty,Loading,Field,SectionHead,PanelHead,TextLink,Resource,useResource,useSubmit,Badge} from './ui';
import {Vehicles,Services,Appointments,Booking,Orders,Diagnostics,Profile,Schedule,People} from './pages';
const roleNames={client:'Клиент',admin:'Администратор',master:'Мастер-диагност'};
const navigation=[['overview','Обзор',LayoutDashboard],['appointments','Записи',CalendarDays],['vehicles','Автомобили',Car],['services','Услуги',Wrench],['orders','Заказ-наряды',ClipboardList],['diagnostics','Диагностика',Activity],['schedule','Расписание',Clock3],['people','Пользователи',Users]];
export function Brand(){return <div className="brand"><span className="brand-icon"><Wrench size={23}/></span><span>garage<span className="brand-dot">.</span></span></div>;}
function Auth({onLogin,mode='login',onBack}){
 const [register,setRegister]=useState(mode==='register'),[form,setForm]=useState({email:'',password:'',full_name:'',phone:''});
 const submit=useSubmit(async()=>{if(register)await api('/auth/register',{method:'POST',body:{...form,phone:form.phone||null}});onLogin(await api('/auth/login',{method:'POST',body:{email:form.email,password:form.password}}));});
 const field=(key)=>({value:form[key],onChange:e=>setForm({...form,[key]:e.target.value})});
 return <div className="auth-layout"><section className="auth-story"><Brand/><div><span className="eyebrow">GARAGE</span><h1>Запись и обслуживание<br/>автомобилей.</h1><p>Записывайтесь на обслуживание.<br/>Следите за ремонтом. Сохраняйте историю.</p></div><div className="auth-foot"><span><ShieldCheck size={18}/> Автосервис</span><span>GARAGE / SERVICE</span></div></section><main className="auth-main"><div className="auth-card"><button className="text-link" onClick={onBack}>← О сервисе</button><span className="eyebrow">ЛИЧНЫЙ КАБИНЕТ</span><h2>{register?'Добро пожаловать':'С возвращением'}</h2><p>{register?'Создайте аккаунт, чтобы записать автомобиль.':'Войдите, чтобы продолжить заботиться о машине.'}</p><div className="tabs"><button className={!register?'selected':''} onClick={()=>setRegister(false)}>Вход</button><button className={register?'selected':''} onClick={()=>setRegister(true)}>Регистрация</button></div><form onSubmit={submit.run}>{register && <Field label="Ваше имя" required autoComplete="name" maxLength={200} {...field('full_name')}/>}<Field label="Электронная почта" type="email" required autoComplete="email" {...field('email')}/>{register && <Field label="Телефон · необязательно" type="tel" autoComplete="tel" maxLength={30} {...field('phone')}/>}<Field label="Пароль" type="password" required minLength={register?8:1} maxLength={128} autoComplete={register?'new-password':'current-password'} {...field('password')}/>{register && <small>Не менее 8 символов.</small>}<ErrorBox error={submit.error}/><Button loading={submit.busy} kind="wide">{register?'Создать аккаунт':'Войти в кабинет'}<ArrowRight size={18}/></Button></form><p className="auth-note"><ShieldCheck size={16}/> Доступ к вашим автомобилям и истории обслуживания</p></div></main></div>;
}
function localDay(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
function Overview({user,navigate,onBook}){
 const [vehicleId,setVehicleId]=useState('');
 const garage=useResource(()=>user.role==='client'?api('/vehicles'):Promise.resolve([]),[user.id]);
 const vehicles=garage.data||[];
 const vehicle=vehicles.find(v=>v.id===Number(vehicleId))||vehicles[0];
 const vehicleQuery=vehicle?'?'+new URLSearchParams({vehicle_id:vehicle.id}):'';
 const r=useResource(()=>garage.loading||garage.error?Promise.resolve(null):Promise.all([
  api('/appointments'+vehicleQuery),api('/work-orders'+vehicleQuery),api('/services'),
 ]),[garage.loading,garage.error,vehicleQuery]);
 return <Resource resource={garage}>{()=> <Resource resource={r}>{data=>{
 if(!data)return null;
 const [appointments,orders,services]=data;
 const related=appointments;
 const next=related.filter(a=>['new','confirmed','in_progress'].includes(a.status)&&new Date(a.ends_at)>=new Date()).sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
 return <><div className="reference-heading"><div><h1>Обзор обслуживания</h1><p>{user.full_name} · {user.role==='client'?'Личный кабинет':user.role==='admin'?'Администратор':'Мастер'}</p></div>{user.role==='client'&&<Button onClick={onBook}><Plus size={16}/>Запись на сервис</Button>}</div><div className="reference-grid"><div><section><PanelHead title="Ближайшие визиты"/><div className="station-days">{Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()+i);const n=related.filter(a=>['new','confirmed','in_progress'].includes(a.status)&&new Date(a.starts_at).toDateString()===d.toDateString()).length;return <button key={i} className={n?'has-visit':''} onClick={()=>navigate(`appointments?day=${localDay(d)}`)}><span>{d.toLocaleDateString('ru-RU',{weekday:'short'})}</span><strong>{d.getDate()}</strong><small>{n?`${n} записей`:'Нет записей'}</small></button>;})}</div></section>{user.role==='client'?<section className="overview-vehicles"><PanelHead title="Мои автомобили"/>{vehicles.length?<div className="overview-vehicle-grid">{vehicles.map(v=><button key={v.id} className={`overview-vehicle-card ${vehicle?.id===v.id?'selected':''}`} onClick={()=>setVehicleId(v.id)}><Car size={28}/><strong>{v.brand} {v.model}</strong><span>{v.plate_number||'Без госномера'} · {v.production_year||'Год не указан'}</span><small>{v.vin||'VIN не указан'}</small></button>)}</div>:<Empty title="Добавьте автомобиль" text="Данные машины нужны для записи на сервис." action={<Button onClick={()=>navigate('vehicles')}>Добавить</Button>}/>}</section>:<section className="staff-overview"><PanelHead title="Текущие работы" action={<TextLink onClick={()=>navigate('orders')}>Все заказ-наряды</TextLink>}/><div className="stats">{[['Новые заявки',appointments.filter(a=>a.status==='new').length],['Ожидают визита',appointments.filter(a=>a.status==='confirmed').length],['В работе',appointments.filter(a=>a.status==='in_progress').length]].map(([label,count])=><div className="stat" key={label}><strong>{count}</strong><span>{label}</span></div>)}</div>{appointments.filter(a=>['confirmed','in_progress'].includes(a.status)).slice(0,5).map(a=><button className="reference-order" key={a.id} onClick={()=>navigate(`appointments?id=${a.id}`)}><strong>{a.vehicle_label||`Автомобиль № ${a.vehicle_id}`}</strong><span>{dateTime(a.starts_at)}</span><Badge status={a.status}/></button>)}</section>}<section className="reference-orders"><PanelHead title="Последнее обслуживание"/>{orders.filter(o=>o.status==='completed'&&related.some(a=>a.id===o.appointment_id&&a.status==='completed')).length?orders.filter(o=>o.status==='completed'&&related.some(a=>a.id===o.appointment_id&&a.status==='completed')).slice(0,3).map(o=><button className="reference-order" key={o.id} onClick={()=>navigate(`orders?id=${o.id}`)}><span>№ {o.id}</span><strong>{o.work_description}</strong><Badge status={o.status}/><span>{money(o.total_cost)}</span></button>):<p className="reference-empty">После обслуживания здесь появится история работ.</p>}</section></div><aside className="service-aside"><section><PanelHead title="Услуги сервиса" action={<TextLink onClick={()=>navigate('services')}>Все</TextLink>}/>{services.slice(0,4).map((s,i)=><button key={s.id} className="reference-service" onClick={()=>navigate(`services?id=${s.id}`)}><span className="service-number">{String(i+1).padStart(2,'0')}</span><div><strong>{s.name}</strong><small>{money(s.price)} · {s.duration_minutes} мин</small></div><ArrowUpRight size={14}/></button>)}</section><section className="visit-sidebar"><PanelHead title="Ваши записи" action={<CalendarDays size={17}/>}/>{next.length?next.slice(0,3).map((a,i)=><button className={`visit-note ${i===0?'first':''}`} key={a.id} onClick={()=>navigate(`appointments?id=${a.id}`)}><span className="visit-dot"/><div><strong>{a.services.map(s=>s.name).join(', ')||'Обслуживание'}</strong><small>{dateTime(a.starts_at)}</small><div className="visit-note-bottom"><Badge status={a.status}/><span>{money(a.total_price)}</span></div></div></button>):<p className="reference-empty">Предстоящих записей нет.</p>}{user.role==='client'&&<button className="reference-book" onClick={onBook}>Выбрать время<ArrowRight size={15}/></button>}</section></aside></div></>;
 }}</Resource>}</Resource>;
}
function ErrorToast(){
 const ref=useRef(null);
 const [message,setMessage]=useState('');
 useEffect(()=>{
  let timer;
  const show=event=>{
   setMessage(event.detail);
   clearTimeout(timer);
   const toast=ref.current;
   if(toast?.showPopover){
    if(toast.matches(':popover-open'))toast.hidePopover();
    toast.showPopover();
   }
   timer=setTimeout(()=>{if(toast?.matches(':popover-open'))toast.hidePopover();setMessage('');},4500);
  };
  window.addEventListener('garage-submit-error',show);
  return ()=>{clearTimeout(timer);window.removeEventListener('garage-submit-error',show);};
 },[]);
 return <div ref={ref} popover="manual" className="toast toast-error" role="alert">{message}</div>;
}

export default function App(){
 const [authMode,setAuthMode]=useState(null);
 const [user,setUser]=useState(null),[initial,setInitial]=useState(true),[bootError,setBootError]=useState(null),[route,setPage]=useState(location.hash.slice(1)||'overview'),[booking,setBooking]=useState(false),[navOpen,setNavOpen]=useState(false),[version,setVersion]=useState(0),[notice,setNotice]=useState('');
 const init=async()=>{setInitial(true);setBootError(null);try{const account=await api('/auth/me');setUser(account);}catch(e){if(e.status!==401)setBootError(e);}finally{setInitial(false);}};
 useEffect(()=>{init(); const expired=()=>{setUser(null);setBooking(false);setNotice('Сессия завершена. Войдите снова.');};const hash=()=>{setPage(location.hash.slice(1)||'overview');setNavOpen(false);};window.addEventListener('hashchange',hash);window.addEventListener('session-expired',expired);return()=>{window.removeEventListener('hashchange',hash);window.removeEventListener('session-expired',expired);};},[]);
 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),5000);return()=>clearTimeout(t);},[notice]);
 const [page,params]=route.split('?');
 const navigate=p=>{location.hash=p;setPage(p);setNavOpen(false);};
 const changed=(message='Изменения сохранены')=>{setVersion(v=>v+1);setNotice(message);};
 const logout=useSubmit(async()=>{await api('/auth/logout',{method:'POST'});setUser(null);navigate('overview');});
 if(initial)return <Loading/>;
 if(bootError)return <div className="boot-error"><Brand/><h1>Не удалось подключиться</h1><ErrorBox error={bootError}/><Button onClick={init}>Попробовать снова</Button></div>;
 if(!user)return <>{authMode?<Auth key={authMode} mode={authMode} onBack={()=>setAuthMode(null)} onLogin={u=>{setUser(u);setAuthMode(null);navigate('overview');}}/>:<About onEnter={setAuthMode}/>}{notice&&<div className="toast" role="status">{notice}</div>}</>;
 const nav=navigation.filter(([id])=>!(id==='vehicles'&&user.role==='master')&&!(id==='schedule'&&user.role==='client')&&!(id==='people'&&user.role!=='admin'));
 const allowed=nav.some(([id])=>id===page)||page==='profile';
 const props={user,onChange:changed,navigate,params};
 return <div className="app-shell"><ErrorToast/><aside className={`sidebar ${navOpen?'open':''}`}><Brand/><div className="workspace-label">ПРОСТРАНСТВО {user.role==='client'?'КЛИЕНТА':'СЕРВИСА'}</div><nav>{nav.map(([id,label,Icon])=><a key={id} title={label} href={`#${id}`} aria-current={page===id?'page':undefined} className={page===id?'active':''} onClick={()=>setNavOpen(false)}><Icon size={20}/>{label}{page===id&&<span className="nav-dot"/>}</a>)}</nav><div className="sidebar-bottom"><button className="user-card" title="Мой профиль" onClick={()=>navigate('profile')}><span className="avatar">{user.full_name.slice(0,1).toUpperCase()}</span><span><strong>{user.full_name}</strong><small>{roleNames[user.role]}</small></span><UserRound size={17}/></button><button className="logout" title="Выйти из аккаунта" onClick={logout.run} disabled={logout.busy}><LogOut size={16}/> Выйти из аккаунта</button><ErrorBox error={logout.error}/></div></aside>{navOpen&&<button className="nav-scrim" aria-label="Закрыть меню" onClick={()=>setNavOpen(false)}/>}<div className="main-wrap"><header className="topbar"><button className="icon-button mobile-menu" aria-label="Открыть меню" onClick={()=>setNavOpen(!navOpen)}><Menu/></button><span>Мой Garage <span className="crumb">/ {nav.find(([id])=>id===page)?.[1]||'Профиль'}</span></span><div><span className="today">{new Date().toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'})}</span><span className="top-avatar">{user.full_name.slice(0,1)}</span></div></header><main className="content" key={`${user.id}-${route}-${version}`}>{!allowed?<Empty title="Раздел недоступен" action={<Button onClick={()=>navigate('overview')}>На главную</Button>}/>:page==='overview'?<Overview user={user} navigate={navigate} onBook={service=>setBooking(service?.id ? service : true)}/>:page==='vehicles'?<Vehicles {...props}/>:page==='services'?<Services {...props} params={params} onBook={service=>setBooking(service?.id ? service : true)}/>:page==='appointments'?<Appointments {...props} onBook={service=>setBooking(service?.id ? service : true)}/>:page==='orders'?<Orders {...props}/>:page==='diagnostics'?<Diagnostics {...props}/>:page==='profile'?<Profile {...props} setUser={setUser}/>:page==='schedule'?<Schedule {...props}/>:<People {...props}/>}</main><footer className="page-footer"><span>Garage</span><span>Личный кабинет</span></footer></div>{booking&&<Booking onVehicleAdded={()=>changed('Автомобиль сохранён')} initialService={booking===true?null:booking} user={user} onClose={()=>setBooking(false)} onDone={()=>{setBooking(false);changed('Вы записаны на обслуживание');navigate('appointments');}}/>}{notice&&<div className="toast" role="status"><Check size={18}/>{notice}</div>}</div>;
}
