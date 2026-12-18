import { useState, useEffect, useRef, useCallback } from "react";

// ─── Supabase Connection ──────────────────────────────────────────────────────
const SB_URL = "https://hcwofnjtqtalvdbuklov.supabase.co";
const SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhjd29mbmp0cXRhbHZkYnVrbG92Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY1MDQ2MjUsImV4cCI6MjA5MjA4MDYyNX0.T2zIU7nV8h0aPXZwo3UzoUaxAYf26HkIgnpPs9Qq51s";
const VAPID_PUBLIC_KEY = "BNX4jGzMGn8XUgPXjnLto8Qu19SkbkvgIhRvWyTwemULPEYpMogjsCRc_cRfRqM4UlCFp-KUc7jyzqU76H_VC8Y";

const sb = async (path, method="GET", body=null, extra={}) => {
  const headers = {"apikey":SB_KEY,"Authorization":`Bearer ${SB_KEY}`,...(body?{"Content-Type":"application/json"}:{}),...extra};
  const r = await fetch(`${SB_URL}/rest/v1/${path}`,{method,headers,body:body?JSON.stringify(body):null});
  if(!r.ok){const e=await r.text().catch(()=>"");throw new Error(`${r.status}: ${e}`);}
  const t=await r.text().catch(()=>"");return t?JSON.parse(t):[];
};

const mapEmp=r=>({id:r.id,name:r.name,role:r.role,email:r.email||"",phone:r.phone||"",position:r.position||"",department:r.department||"",salary:r.salary||"",startDate:r.start_date||"",workStart:r.work_start||"",workEnd:r.work_end||"",graceMins:r.grace_mins,workDays:r.work_days||"",maxLeaveDays:r.max_leave_days,note:r.note||"",avatar:r.avatar||"",weekSchedule:r.week_schedule,birthday:r.birthday||""});

const call = async (action, params = {}) => {
  try {
    if(action==="login"){
      const rows=await sb(`employees?id=eq.${encodeURIComponent(params.id.toUpperCase())}&select=*`);
      if(rows.length&&String(rows[0].pin)===String(params.pin)){const{pin,...s}=rows[0];return{success:true,user:mapEmp(s)};}
      return{success:false,message:"รหัสพนักงานหรือ PIN ไม่ถูกต้อง"};
    }else if(action==="getEmployees"){
      const rows=await sb("employees?select=*&order=id");
      return{success:true,data:rows.map(r=>{const{pin,...s}=r;return mapEmp(s);})};
    }else if(action==="getConfig"){
      const rows=await sb("config?select=*");const cfg={};rows.forEach(r=>{cfg[r.key]=r.value;});
      return{success:true,data:cfg};
    }else if(action==="saveConfig"){
      const val=typeof params.data==="string"?JSON.parse(params.data):params.data;
      await sb("config?on_conflict=key","POST",[{key:params.configKey,value:val}],{"Prefer":"resolution=merge-duplicates,return=minimal"});
      return{success:true};
    }else if(action==="getRecords"){
      const rows=await sb("records?select=*&order=date.desc");const records={};
      rows.forEach(r=>{if(!records[r.date])records[r.date]={};
        records[r.date][r.emp_id]={checkIn:r.check_in,checkOut:r.check_out,checkInLat:r.lat_in,checkInLng:r.lng_in,checkOutLat:r.lat_out,checkOutLng:r.lng_out,leaveType:r.leave_type,leaveReason:r.leave_reason,leaveStatus:r.leave_status,approvedBy:r.approved_by,breakStart:r.break_start,breakEnd:r.break_end};});
      return{success:true,data:records};
    }else if(action==="checkIn"){
      const{date,empId,time,lat,lng}=params;
      const ex=await sb(`records?date=eq.${date}&emp_id=eq.${encodeURIComponent(empId)}&select=check_in`);
      if(ex.length&&ex[0].check_in)return{success:true,alreadyCheckedIn:true,checkIn:ex[0].check_in};
      await sb("records?on_conflict=date,emp_id","POST",[{date,emp_id:empId,check_in:time,lat_in:+lat||0,lng_in:+lng||0}],{"Prefer":"resolution=merge-duplicates,return=minimal"});
      return{success:true};
    }else if(action==="checkOut"){
      const{date,empId,time,lat,lng}=params;
      const ex=await sb(`records?date=eq.${date}&emp_id=eq.${encodeURIComponent(empId)}&select=check_in,check_out`);
      if(!ex.length||!ex[0].check_in)return{success:false,message:"ไม่พบข้อมูลเช็คอิน — กรุณาเช็คอินก่อน"};
      if(ex[0].check_out)return{success:true,alreadyCheckedOut:true,checkOut:ex[0].check_out};
      await sb(`records?date=eq.${date}&emp_id=eq.${encodeURIComponent(empId)}`,"PATCH",{check_out:time,lat_out:+lat||0,lng_out:+lng||0});
      return{success:true};
    }else if(action==="breakStart"){
      const{date,empId,time}=params;
      const ex=await sb(`records?date=eq.${date}&emp_id=eq.${encodeURIComponent(empId)}&select=break_start`);
      if(!ex.length)return{success:false,message:"ไม่พบข้อมูลเช็คอิน"};
      if(ex[0].break_start)return{success:true,alreadyStarted:true,breakStart:ex[0].break_start};
      await sb(`records?date=eq.${date}&emp_id=eq.${encodeURIComponent(empId)}`,"PATCH",{break_start:time});
      return{success:true};
    }else if(action==="breakEnd"){
      const{date,empId,time}=params;
      const ex=await sb(`records?date=eq.${date}&emp_id=eq.${encodeURIComponent(empId)}&select=break_start,break_end`);
      if(!ex.length)return{success:false,message:"ไม่พบข้อมูล"};
      if(ex[0].break_end)return{success:true,alreadyEnded:true,breakEnd:ex[0].break_end};
      if(!ex[0].break_start)return{success:false,message:"ยังไม่ได้เริ่มพัก"};
      await sb(`records?date=eq.${date}&emp_id=eq.${encodeURIComponent(empId)}`,"PATCH",{break_end:time});
      return{success:true};
    }else if(action==="submitLeave"){
      const{empId,startDate,endDate,leaveType,reason}=params;const dates=[];
      let cur=new Date(startDate+"T12:00:00");const end=new Date(endDate+"T12:00:00");
      while(cur<=end){dates.push(cur.toLocaleDateString("en-CA"));cur.setDate(cur.getDate()+1);}
      await sb("records?on_conflict=date,emp_id","POST",dates.map(d=>({date:d,emp_id:empId,leave_type:leaveType,leave_reason:reason,leave_status:"pending"})),{"Prefer":"resolution=merge-duplicates,return=minimal"});
      return{success:true,days:dates.length};
    }else if(action==="approveLeave"||action==="rejectLeave"){
      const status=action==="approveLeave"?"approved":"rejected";
      await sb(`records?date=eq.${params.date}&emp_id=eq.${encodeURIComponent(params.empId)}`,"PATCH",{leave_status:status,approved_by:params.approvedBy});
      return{success:true,status};
    }else if(action==="cancelLeave"){
      await sb(`records?date=eq.${params.date}&emp_id=eq.${encodeURIComponent(params.empId)}`,"PATCH",{leave_type:null,leave_reason:null,leave_status:null,approved_by:null});
      return{success:true};
    }else if(action==="addEmployee"){
      const p=params;await sb("employees","POST",[{id:p.id,name:p.name,pin:p.pin,role:p.role||"employee",email:p.email||"",phone:p.phone||"",position:p.position||"",department:p.department||"",salary:p.salary||"",start_date:p.startDate||"",work_start:p.workStart||"",work_end:p.workEnd||"",grace_mins:p.graceMins!=null&&p.graceMins!==""?Number(p.graceMins):null,work_days:p.workDays||"",max_leave_days:p.maxLeaveDays!=null&&p.maxLeaveDays!==""?Number(p.maxLeaveDays):null,note:p.note||"",avatar:p.avatar||"",week_schedule:p.weekSchedule?(typeof p.weekSchedule==="string"?JSON.parse(p.weekSchedule):p.weekSchedule):null}]);
      return{success:true};
    }else if(action==="updateEmployee"){
      const{id,...fields}=params;const mapped={};
      const MAP={name:"name",pin:"pin",role:"role",email:"email",phone:"phone",position:"position",department:"department",salary:"salary",startDate:"start_date",workStart:"work_start",workEnd:"work_end",graceMins:"grace_mins",workDays:"work_days",maxLeaveDays:"max_leave_days",note:"note",avatar:"avatar",weekSchedule:"week_schedule"};
      Object.entries(fields).forEach(([k,v])=>{if(v!==undefined&&v!=="undefined"&&MAP[k]){if(k==="weekSchedule"&&typeof v==="string"){try{mapped[MAP[k]]=JSON.parse(v);}catch{mapped[MAP[k]]=v;}}else if(k==="graceMins"||k==="maxLeaveDays")mapped[MAP[k]]=v!==""?Number(v):null;else mapped[MAP[k]]=v;}});
      await sb(`employees?id=eq.${encodeURIComponent(id)}`,"PATCH",mapped);
      return{success:true};
    }else if(action==="deleteEmployee"){
      await sb(`employees?id=eq.${encodeURIComponent(params.id)}`,"DELETE");return{success:true};
    }else if(action==="deleteRecord"){
      await sb(`records?date=eq.${params.date}&emp_id=eq.${encodeURIComponent(params.empId)}`,"DELETE");return{success:true,deleted:1};
    }else if(action==="getShifts"){
      const rows=await sb("shifts?select=*&order=date");
      return{success:true,data:rows.map(r=>({week:r.week,empId:r.emp_id,date:r.date,type:r.type,startTime:r.start_time,endTime:r.end_time,note:r.note}))};
    }else if(action==="saveShift"){
      const{empId,date,type,startTime,endTime,note}=params;
      if(type==="default"){await sb(`shifts?date=eq.${date}&emp_id=eq.${encodeURIComponent(empId)}`,"DELETE");}
      else{const d=new Date(date+"T12:00:00");const jan4=new Date(d.getFullYear(),0,4);const wk=Math.ceil(((d-jan4)/86400000+jan4.getDay()+1)/7);const week=`${d.getFullYear()}-W${String(wk).padStart(2,"0")}`;
        await sb("shifts?on_conflict=date,emp_id","POST",[{week,emp_id:empId,date,type,start_time:startTime||"",end_time:endTime||"",note:note||""}],{"Prefer":"resolution=merge-duplicates,return=minimal"});}
      return{success:true};
    }else if(action==="savePushSubscription"){
      const{empId,endpoint,p256dh,auth}=params;
      await sb("push_subscriptions?on_conflict=endpoint","POST",[{emp_id:empId,endpoint,p256dh,auth}],{"Prefer":"resolution=merge-duplicates,return=minimal"});
      return{success:true};
    }else if(action==="deletePushSubscription"){
      await sb(`push_subscriptions?endpoint=eq.${encodeURIComponent(params.endpoint)}`,"DELETE");
      return{success:true};
    }else if(action==="deduplicateRecords"){return{success:true,deleted:0};}
    else{return{success:false,message:"unknown action: "+action};}
  } catch(e){return{success:false,message:String(e)};}
};

// ─── Pending Queue — กันเช็คอินหาย ถ้ามือถือ kill app กลางอากาศ ──────────────
// เก็บ action ที่ยังไม่ถึง server ไว้ใน localStorage
// เปิดแอปครั้งถัดไปจะ retry อัตโนมัติ
const PQ_KEY = "tv_pending_queue";
const pqLoad  = () => { try { return JSON.parse(localStorage.getItem(PQ_KEY)||"[]"); } catch { return []; } };
const pqSave  = (q) => { try { localStorage.setItem(PQ_KEY, JSON.stringify(q)); } catch {} };
const pqAdd   = (item) => { const q = pqLoad(); q.push(item); pqSave(q); };
const pqRemove= (action, empId) => { pqSave(pqLoad().filter(i => !(i.action===action && i.params.empId===empId))); };
const pqFlush = async (onRetried) => {
  const q = pqLoad();
  if (!q.length) return 0;
  const failed = [];
  for (const item of q) {
    try {
      const r = await call(item.action, item.params);
      if (!r.success) failed.push(item);
      else if (onRetried) onRetried(item);
    } catch { failed.push(item); }
  }
  pqSave(failed);
  return q.length - failed.length;
};
// ─── Helpers ──────────────────────────────────────────────────────────────────
const haversine = (a,b,c,d) => {
  const R=6371000,dL=((c-a)*Math.PI)/180,dO=((d-b)*Math.PI)/180;
  const x=Math.sin(dL/2)**2+Math.cos(a*Math.PI/180)*Math.cos(c*Math.PI/180)*Math.sin(dO/2)**2;
  return R*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));
};

// Bangkok local date — fixes timezone mismatch
const today = () => new Date().toLocaleDateString("en-CA", { timeZone:"Asia/Bangkok" });
const nowISO = () => new Date().toISOString();

const ft = iso => { if(!iso)return"—"; try{return new Date(iso).toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Bangkok"})}catch{return iso}};
const fd = s => { if(!s)return"—"; try{const d=String(s).length===10?new Date(s+"T12:00:00"):new Date(s);return isNaN(d)?"—":d.toLocaleDateString("th-TH",{day:"numeric",month:"short",year:"2-digit",timeZone:"Asia/Bangkok"})}catch{return s}};
const dm = (a,b) => { if(!a||!b)return null;const v=Math.round((new Date(b)-new Date(a))/60000);return v<0?null:v; };
const hm = m => { if(m==null||m<0)return"—";return`${Math.floor(m/60)}:${String(m%60).padStart(2,"0")}`; };
const addMin = (t,n) => { const[h,m]=t.split(":").map(Number),x=h*60+m+n;return`${String(Math.floor(x/60)).padStart(2,"0")}:${String(x%60).padStart(2,"0")}`; };
const timeToMins = t => { if(!t)return 0;const[h,m]=t.split(":").map(Number);return h*60+m; };
const DAYS_TH = ["อา","จ","อ","พ","พฤ","ศ","ส"];

// ─── Sound notifications ──────────────────────────────────────────────────────
const playSound = (type) => {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    const sounds = {
      checkin:    { freq:[523,659,784],  dur:0.12, vol:0.35 }, // do-mi-sol ✓
      checkout:   { freq:[784,659,523],  dur:0.12, vol:0.3  }, // sol-mi-do ↓
      breakstart: { freq:[440,440],      dur:0.18, vol:0.25 }, // ding-ding
      breakend:   { freq:[523,784,1047], dur:0.1,  vol:0.3  }, // ding-ding-high ↑
    };
    const s = sounds[type] || sounds.checkin;
    let t = ctx.currentTime;
    s.freq.forEach((f, i) => {
      const o2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      o2.connect(g2); g2.connect(ctx.destination);
      o2.frequency.value = f;
      o2.type = "sine";
      g2.gain.setValueAtTime(0, t + i*s.dur);
      g2.gain.linearRampToValueAtTime(s.vol, t + i*s.dur + 0.02);
      g2.gain.linearRampToValueAtTime(0, t + i*s.dur + s.dur);
      o2.start(t + i*s.dur);
      o2.stop(t + i*s.dur + s.dur + 0.05);
    });
    ctx.close.bind(ctx); // cleanup
  } catch(_) {} // ถ้าเบราว์เซอร์ไม่รองรับก็ไม่ error
};

// OT calculation: net = gross - break, OT = net - normalMins (if >0)
// normalMins = schedule endTime - startTime (e.g. 08:00-18:00 = 600 min)
// Break deduction logic:
// - ถ้าพัก < limit (เช่น 60น.) → นับเป็น limit เต็ม (ceiling)
// - ถ้าพัก > limit → นับจริง (เกินไปกี่นาที)
// - ถ้ายังไม่กดพักเลย → หักตาม limit อยู่ดี (เพราะรวมในชั่วโมงทำงานปกติอยู่แล้ว)
const effectiveBreak = (bm, limitMins) => {
  const limit = limitMins ?? 60;
  if (bm == null) return limit;        // ยังไม่ได้กดพัก → หัก limit เต็ม
  if (bm <= limit) return limit;       // พักไม่ครบ → ยังหัก limit เต็ม
  return bm;                           // พักเกิน → หักตามจริง
};

// OT calculation:
// gross = checkOut - checkIn (นาที)
// effectiveBm = ceiling break (min = limitMins)
// net = gross - effectiveBm  (ชม.ทำงานสุทธิ)
// normalMins = endTime - startTime (ชม.ปกติทั้งหมด รวมพักแล้ว) = เช่น 600 น. สำหรับ 8:00-18:00
// OT = gross - normalMins  (เกินเวลาออกงาน = ทำงานเกินตาราง)
// Round check-in DOWN to nearest hour for OT calc
// 7:50-7:59 → 08:00, 9:50-9:59 → 10:00
const roundCheckInForOT = (checkIn) => {
  if (!checkIn) return null;
  const d = new Date(checkIn);
  const mins = d.getHours()*60 + d.getMinutes();
  const rounded = Math.ceil(mins / 60) * 60;  // round UP to next hour
  // Then we use the EARLIER of: actual or rounded-UP (which becomes the scheduled hour)
  // e.g. 7:50 → ceil → 8h*60 = 480 = 08:00
  return rounded; // minutes from midnight (rounded hour)
};

const calcOT = (checkIn, checkOut, breakStart, breakEnd, s) => {
  if (!checkIn || !checkOut || !s) return null;
  const gross = dm(checkIn, checkOut);
  if (gross == null) return null;
  const limit  = s.breakLimitMins ?? 60;
  const bmReal = dm(breakStart, breakEnd);
  const bmEff  = effectiveBreak(bmReal, limit);
  const net    = gross - bmEff;
  const normalGross = timeToMins(s.endTime) - timeToMins(s.startTime);

  // OT: use rounded check-in (7:50→8:00) vs actual check-out
  // gross_for_OT = checkOut - roundedCheckIn
  const ciRounded = roundCheckInForOT(checkIn); // mins from midnight
  const coMins = new Date(checkOut).getHours()*60 + new Date(checkOut).getMinutes();
  const grossForOT = coMins - ciRounded; // นาที จาก checkIn ปัดขึ้นถึง checkOut
  const ot = grossForOT - normalGross;  // OT = เกินเวลาปกติ

  return {
    gross,                    // เวลารวมจริง (checkOut - checkIn)
    grossForOT: Math.max(0, grossForOT), // เวลาหลังปัด checkIn
    bmReal,
    bmEff,
    net,
    normal: normalGross,
    ot:   Math.max(0, ot),
    isOT: ot > 0,
    overBreak: bmReal != null ? Math.max(0, bmReal - limit) : 0,
  };
};

// Break status pill
const breakStatus = (bm, limitMins) => {
  if (bm == null) return null;
  const limit = limitMins ?? 60;
  const over  = bm - limit;
  if (over > 0)  return { l:`พักเกิน ${over}น.`, c:"var(--red)",    bg:"var(--redBg)" };
  if (over === 0) return { l:`พักครบ ${hm(bm)}`,  c:"var(--acc)",    bg:"var(--accBg)" };
  return             { l:`พัก ${hm(bm)}/${limit}น.`, c:"var(--yellow)", bg:"var(--yellowBg)" };
};

// ─── Per-day-of-week schedule ────────────────────────────────────────────────
// weekSchedule: { "1":{"s":"08:00","e":"17:00"}, ... } null = off
// Returns null if day off, or {startTime, endTime, graceMins, maxLeaveDays}
// ─── Shifts override ─────────────────────────────────────────────────────────
let _shiftsMap = {};
const setShiftsMap = (data) => {
  _shiftsMap = {};
  (data||[]).forEach(s=>{ _shiftsMap[`${s.date}|${s.empId}`] = s; });
};
const getShiftOverride = (dateStr, empId) => _shiftsMap[`${dateStr}|${empId}`] || null;

const getScheduleForDate = (dateStr, emp, gSch) => {
  if (!dateStr) return null;
  // ✅ Shifts override ก่อนเสมอ
  if (emp?.id) {
    const ov = getShiftOverride(dateStr, emp.id);
    if (ov) {
      const extra = {
        graceMins:      emp?.graceMins      != null ? +emp.graceMins      : (gSch?.graceMins      ?? 15),
        maxLeaveDays:   emp?.maxLeaveDays   != null ? +emp.maxLeaveDays   : (gSch?.maxLeaveDays   ?? 10),
        breakLimitMins: emp?.breakLimitMins != null ? +emp.breakLimitMins : (gSch?.breakLimitMins ?? 60),
      };
      if (ov.type === "off")  return null; // หยุดแทน
      if (ov.type === "work" && ov.startTime && ov.endTime)
        return { startTime:ov.startTime, endTime:ov.endTime, ...extra, isShiftOverride:true };
    }
  }
  const dow = new Date(dateStr + "T12:00:00").getDay();
  const ws = emp?.weekSchedule;
  const baseExtra = {
    graceMins:      emp?.graceMins      != null ? +emp.graceMins      : (gSch?.graceMins      ?? 15),
    maxLeaveDays:   emp?.maxLeaveDays   != null ? +emp.maxLeaveDays   : (gSch?.maxLeaveDays   ?? 10),
    breakLimitMins: emp?.breakLimitMins != null ? +emp.breakLimitMins : (gSch?.breakLimitMins ?? 60),
  };

  if (ws && typeof ws === "object" && Object.keys(ws).length > 0) {
    const day = ws[String(dow)];
    if (day === null) return null;              // null = ตั้งใจให้เป็นวันหยุด
    if (day && day.s && day.e) {               // มีตารางส่วนตัวสำหรับวันนี้
      return { startTime: day.s, endTime: day.e, ...baseExtra };
    }
    // ไม่มีวันนี้ใน weekSchedule = วันหยุด (ตัวแก้ไขตารางลบ key ออกเมื่อปิดวัน และหน้าโปรไฟล์ก็แสดงเป็นวันหยุด)
    return null;
  }

  // Fallback: global schedule
  const workDays = (emp?.workDays || gSch?.workDays || "1,2,3,4,5").split(",").filter(Boolean).map(Number);
  if (!workDays.includes(dow)) return null;    // ไม่ใช่วันทำงาน
  return {
    startTime:    emp?.workStart || gSch?.startTime || "08:30",
    endTime:      emp?.workEnd   || gSch?.endTime   || "17:30",
    ...baseExtra,
  };
};

// Get schedule for TODAY specifically
const getTodaySchedule = (emp, gSch) => getScheduleForDate(today(), emp, gSch);

const STATUS = (rec, s, now) => {
  if (!s) return { l:"วันหยุด", c:"var(--tx3)", bg:"transparent", isOff:true };
  if (!rec || !rec.checkIn) {
    // Check if work time has passed without check-in
    if (now) {
      const nowMins = now.getHours()*60+now.getMinutes();
      const startMins = timeToMins(s.startTime);
      if (nowMins > startMins + s.graceMins) return { l:"ขาดงาน/ยังไม่เข้า", c:"var(--orange)", bg:"var(--orangeBg)" };
      if (nowMins <= startMins + s.graceMins) return { l:"ยังไม่เข้างาน", c:"var(--tx2)", bg:"transparent" };
    }
    return { l:"ยังไม่เข้างาน", c:"var(--tx2)", bg:"transparent" };
  }
  if (rec.leaveType) {
    const ls = rec.leaveStatus || "pending";
    const lbl = {sick:"ลาป่วย",personal:"ลากิจ",vacation:"ลาพักร้อน",holiday:"ลานักขัตฤกษ์"}[rec.leaveType]||"ลา";
    if (ls === "approved") return { l:`✓ ${lbl}`, c:"var(--purple)", bg:"var(--purpleBg)" };
    if (ls === "rejected") return { l:`✗ ${lbl}`, c:"var(--red)",    bg:"var(--redBg)" };
    return { l:`⏳ ${lbl} (รออนุมัติ)`, c:"var(--yellow)", bg:"var(--yellowBg)" };
  }
  if (!rec.checkOut) return { l:"กำลังทำงาน", c:"var(--acc)", bg:"var(--accBg)" };

  const cin  = new Date(rec.checkIn);
  const cout = new Date(rec.checkOut);
  const cM   = cin.getHours()*60+cin.getMinutes();
  const oM   = cout.getHours()*60+cout.getMinutes();
  const startMins = timeToMins(s.startTime);
  const endMins   = timeToMins(s.endTime);
  const late  = cM > startMins + s.graceMins;
  const early = oM < endMins;          // ออกก่อน endTime = ออกก่อนเวลา
  if (late && early) return { l:"สาย+ออกก่อน", c:"var(--orange)", bg:"var(--orangeBg)" };
  if (late)          return { l:`มาสาย ${cM-startMins}น.`, c:"var(--yellow)", bg:"var(--yellowBg)" };
  if (early)         return { l:"ออกก่อนเวลา", c:"var(--orange)", bg:"var(--orangeBg)" };
  return { l:"ปกติ ✓", c:"var(--acc)", bg:"var(--accBg)" };
};

// ─── Notification System ───────────────────────────────────────────────────
const NOTIFY_KEY = "tv_notify_enabled";
const getNotifyEnabled = () => { try{ return localStorage.getItem(NOTIFY_KEY)==="1"; }catch{ return false; } };
const setNotifyEnabled = (v) => { try{ localStorage.setItem(NOTIFY_KEY, v?"1":"0"); }catch{} };

// ─── Themes ───────────────────────────────────────────────────────────────────
const THEMES = [
  // ทางการ — กรมท่า เขียวน้ำทะเล เรียบหรู มีมิติ (หน้าตาเดียวของแอป)
  { id:"official", name:"ทางการ", emoji:"🏥", dark:false,
    bg:"#EDF1F5",bg2:"#E6ECF2",bg3:"#F3F6F9",
    card:"#ffffff",card2:"#F3F6F9",
    br:"rgba(15,42,67,.10)",br2:"rgba(15,42,67,.18)",
    tx:"#0F1F33",tx2:"#52637A",tx3:"#7A8798",
    acc:"#0B7A75",acc2:"#0B6B63",
    aB:"rgba(11,122,117,.10)",rB:"rgba(180,35,24,.10)",yB:"rgba(180,83,9,.12)",pB:"rgba(91,60,165,.10)",oB:"rgba(194,65,12,.10)",
    red:"#B42318",yellow:"#B45309",purple:"#5B3CA5",orange:"#C2410C",
    hdrBg:"#0F2A43",hdrTx:"#ffffff",hdrTx2:"#B9C7D6",hdrBtn:"rgba(255,255,255,.14)",
    shadow:"0 6px 16px rgba(15,42,67,.08)",
    shadow2:"0 14px 32px rgba(15,42,67,.16),0 2px 6px rgba(15,42,67,.08)" },
];
const TV = t => ({
  "--bg":t.bg,"--bg2":t.bg2,"--bg3":t.bg3,
  "--card":t.card,"--card2":t.card2,"--br":t.br,"--br2":t.br2,
  "--tx":t.tx,"--tx2":t.tx2,"--tx3":t.tx3,
  "--acc":t.acc,"--acc2":t.acc2,
  "--accBg":t.aB,"--redBg":t.rB,"--yellowBg":t.yB,"--purpleBg":t.pB,"--orangeBg":t.oB,
  "--red":t.red,"--yellow":t.yellow,"--purple":t.purple,"--orange":t.orange,
  "--hdrBg":t.hdrBg||t.card,"--hdrTx":t.hdrTx||t.tx,"--hdrTx2":t.hdrTx2||t.tx2,"--hdrBtn":t.hdrBtn||t.card2,
  "--shadow":t.shadow||"none","--shadow2":t.shadow2||"0 8px 24px rgba(0,0,0,.12)",
});

// สี header ช่วงคริสต์มาส (ใช้แทนกรมท่าอัตโนมัติ 1–25 ธ.ค.)
const XMAS_HDR = {
  hdrBg:"linear-gradient(160deg,#C62828 0%,#9E1B22 55%,#6E1018 100%)",
  hdrTx:"#ffffff",hdrTx2:"#FAD4CF",hdrBtn:"rgba(255,255,255,.18)",
};
// ─── แบรนด์ (แก้ชื่อที่เดียวตรงนี้) ───
const BRAND_TYPE = "โรงพยาบาลสัตว์";
const BRAND_NAME = "ท่านาเว็ท";
const BRAND_FULL = BRAND_TYPE + BRAND_NAME;
// ─── คริสต์มาส (เปิดอัตโนมัติ 1–25 ธ.ค. ตามเวลาไทย) ───
const xmasInfo = () => {
  const d = new Date(new Date().toLocaleString("en-US",{timeZone:"Asia/Bangkok"}));
  const m = d.getMonth()+1, day = d.getDate();
  if (m!==12 || day>25) return {on:false,isDay:false,left:0};
  return {on:true, isDay:day===25, left:25-day, eve:day===24};
};
const Snowfall = ({count=26}) => (
  <div aria-hidden="true" style={{position:"absolute",inset:0,overflow:"hidden",pointerEvents:"none",borderRadius:"inherit"}}>
    {Array.from({length:count}).map((_,i)=>{
      const sz = 3 + (i*7)%5;
      return <span key={i} style={{position:"absolute",top:-12,left:`${(i*37)%100}%`,width:sz,height:sz,borderRadius:"50%",background:"#fff",opacity:.35+((i*13)%6)/10,
        animation:`tvSnow ${7+(i*11)%7}s linear ${-((i*5)%12)}s infinite`,"--dx":`${((i%2)?1:-1)*(10+(i*3)%22)}px`}}/>;
    })}
  </div>
);
const XmasPopup = ({name,onClose}) => {
  useEffect(()=>{ const t=setTimeout(onClose,12000); return()=>clearTimeout(t); },[]);
  return(
    <div style={{position:"fixed",inset:0,zIndex:800,display:"flex",alignItems:"center",justifyContent:"center",padding:20,background:"rgba(6,18,30,.72)",backdropFilter:"blur(10px)",animation:"fd .3s ease"}} onClick={onClose}>
      <div style={{position:"relative",overflow:"hidden",maxWidth:340,width:"100%",padding:"34px 26px 26px",textAlign:"center",borderRadius:26,background:"linear-gradient(160deg,#12324f,#0F2A43 60%,#0B3B3A)",color:"#fff",boxShadow:"0 24px 60px rgba(0,0,0,.45)",border:"1px solid rgba(255,255,255,.18)",animation:"pop .4s ease"}} onClick={e=>e.stopPropagation()}>
        <Snowfall count={22}/>
        <div style={{position:"relative"}}>
          <div style={{display:"flex",justifyContent:"center"}}><BrandLogo size={72} xmas/></div>
          <div style={{fontSize:13,letterSpacing:".2em",color:"#B9C7D6",marginTop:14}}>MERRY CHRISTMAS</div>
          <div style={{fontSize:24,fontWeight:800,margin:"4px 0 8px"}}>🎄 สุขสันต์วันคริสต์มาส</div>
          {name&&<div style={{fontSize:16,fontWeight:700,color:"#7FE0D6",marginBottom:6}}>{name}</div>}
          <div style={{fontSize:13,color:"#D5E3EE",lineHeight:1.8,marginBottom:18}}>ขอบคุณที่ดูแลน้องๆ สัตว์ป่วยทุกตัวตลอดปีนี้<br/>ขอให้มีความสุข สุขภาพแข็งแรงนะครับ 🎁</div>
          <button onClick={onClose} style={{background:"linear-gradient(135deg,#D64545,#B42318)",color:"#fff",padding:"11px 30px",borderRadius:999,fontWeight:700,fontSize:14,border:"none",boxShadow:"0 8px 20px rgba(180,35,24,.45)"}}>ขอบคุณครับ 🎅</button>
        </div>
      </div>
    </div>
  );
};
const BrandLogo = ({size=72,xmas=false}) => (
  <svg width={size} height={size} viewBox="0 0 96 96" role="img" aria-label={BRAND_FULL} style={{display:"block",filter:"drop-shadow(0 10px 18px rgba(0,0,0,.30))"}}>
    <defs>
      <linearGradient id="bl_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#12A39B"/><stop offset="1" stopColor="#0B6B63"/></linearGradient>
      <linearGradient id="bl_r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff"/><stop offset="1" stopColor="#D5E3EE"/></linearGradient>
    </defs>
    <circle cx="48" cy="48" r="45" fill="url(#bl_g)" stroke="#ffffff" strokeOpacity=".9" strokeWidth="3"/>
    <circle cx="48" cy="48" r="38" fill="none" stroke="#ffffff" strokeOpacity=".35" strokeWidth="1.2"/>
    <g fill="url(#bl_r)">
      <ellipse cx="27" cy="40" rx="6.2" ry="8.2" transform="rotate(-22 27 40)"/>
      <ellipse cx="40" cy="27" rx="6.2" ry="8.6" transform="rotate(-8 40 27)"/>
      <ellipse cx="56" cy="27" rx="6.2" ry="8.6" transform="rotate(8 56 27)"/>
      <ellipse cx="69" cy="40" rx="6.2" ry="8.2" transform="rotate(22 69 40)"/>
      <path d="M48 41c-11 0-20 9-20 17 0 6 4.5 9.5 10 9.5 3.6 0 6-1.4 10-1.4s6.4 1.4 10 1.4c5.5 0 10-3.500 10-9.500 0-8-9-17-20-17z"/>
    </g>
    <path d="M44 50h8v5.500h5.500v8H52V69h-8v-5.500h-5.500v-8H44z" fill="#0B6B63"/>
    {xmas && <g transform="rotate(-14 48 14)">
      <path d="M22 26c2-13 14-21 28-19 8 1 14 5 18 11l-5 9z" fill="#D64545" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round"/>
      <path d="M66 14c8-1 14 3 16 9" fill="none" stroke="#D64545" strokeWidth="6" strokeLinecap="round"/>
      <circle cx="84" cy="25" r="6.5" fill="#fff"/>
      <rect x="17" y="24" width="52" height="11" rx="5.500" fill="#fff"/>
    </g>}
  </svg>
);
// ─── Splash screen (หน้าเปิดแอป) ───
const GPS_TOLERANCE_M = 0; // ผ่อนผันความคลาดเคลื่อน GPS สูงสุดกี่เมตร (0 = เข้มตามรัศมีเป๊ะ)
const SPLASH_MS = 1800; // เวลาโชว์ขั้นต่ำ (มิลลิวินาที) แก้ตรงนี้ได้
const Splash = ({fade=false,intro=true,onSkip}) => {
  const xm = xmasInfo();
  return(
    <div onClick={onSkip} style={{position:"fixed",inset:0,zIndex:2000,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:0,
      background:"radial-gradient(120% 90% at 50% 20%,#17406a 0%,#0F2A43 55%,#0A1D30 100%)",color:"#fff",overflow:"hidden",
      opacity:fade?0:1,transition:"opacity .45s ease",pointerEvents:fade?"none":"auto"}}>
      {xm.on&&<Snowfall count={30}/>}
      <div style={{fontSize:13,letterSpacing:".34em",textIndent:".34em",fontWeight:600,color:"#B9C7D6",animation:intro?"fd .6s ease .25s both":"none"}}>{BRAND_TYPE}</div>
      <div style={{marginTop:2,fontSize:30,fontWeight:800,animation:intro?"fd .6s ease .35s both":"none"}}>{BRAND_NAME}</div>
      <div style={{marginTop:6,fontSize:12,color:"#B9C7D6",animation:intro?"fd .6s ease .5s both":"none"}}>ระบบลงเวลาพนักงาน · Staff Portal</div>
      <div style={{marginTop:34,width:150,height:4,borderRadius:99,background:"rgba(255,255,255,.16)",overflow:"hidden"}}>
        <div style={{height:"100%",width:"100%",borderRadius:99,background:"linear-gradient(90deg,#12A39B,#7FE0D6)",transformOrigin:"left",animation:`tvSplashBar ${SPLASH_MS}ms ease-out both`}}/>
      </div>
    </div>
  );
};
// avatar อาจเป็น emoji, URL (DiceBear) หรือรูปที่อัปโหลด (data:image/jpeg;base64)
const isImgAv = v => !!v && /^(https?:|data:image\/)/.test(v);
// กดรูปโปรไฟล์ → เปิดดูรูปใหญ่ (AvatarViewer ฟัง event นี้อยู่ที่ App)
const openAvatar = (ev, src, name) => { ev.stopPropagation(); ev.preventDefault(); window.dispatchEvent(new CustomEvent("tc-avatar",{detail:{src,name}})); };
const AvT = ({v,name}) => isImgAv(v)
  ? <img src={v} alt="" onClick={ev=>openAvatar(ev,v,name)} style={{width:"1.25em",height:"1.25em",borderRadius:"30%",objectFit:"cover",verticalAlign:"middle",display:"inline-block",cursor:"zoom-in"}}/>
  : <>{v||"🐾"}</>;
function AvatarViewer(){
  const[av,setAv]=useState(null);
  useEffect(()=>{
    const on=e=>setAv(e.detail);
    const key=e=>{ if(e.key==="Escape")setAv(null); };
    window.addEventListener("tc-avatar",on); window.addEventListener("keydown",key);
    return()=>{ window.removeEventListener("tc-avatar",on); window.removeEventListener("keydown",key); };
  },[]);
  if(!av)return null;
  return(
    <div onClick={()=>setAv(null)} style={{position:"fixed",inset:0,zIndex:900,background:"rgba(0,0,0,.78)",backdropFilter:"blur(6px)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:24,gap:14,cursor:"zoom-out"}}>
      <img src={av.src} alt={av.name||""} className="fade" style={{width:"min(82vw,360px)",height:"min(82vw,360px)",objectFit:"cover",borderRadius:28,boxShadow:"0 24px 60px rgba(0,0,0,.45)",border:"3px solid rgba(255,255,255,.85)"}}/>
      {av.name&&<div style={{color:"#fff",fontSize:18,fontWeight:700,textAlign:"center"}}>{av.name}</div>}
      <div style={{color:"rgba(255,255,255,.6)",fontSize:12}}>แตะที่ไหนก็ได้เพื่อปิด</div>
    </div>
  );
}
// ย่อรูปเป็นสี่เหลี่ยมจัตุรัส (crop ตรงกลาง) → JPEG data URL เล็กๆ เก็บในคอลัมน์ avatar ได้เลย
const imageFileToAvatar = (file, px=400) => new Promise((resolve,reject)=>{
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement("canvas"); c.width = c.height = px;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0,0,px,px);
    ctx.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,px,px);
    URL.revokeObjectURL(url);
    resolve(c.toDataURL("image/jpeg",0.78));
  };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("อ่านไฟล์รูปไม่ได้")); };
  img.src = url;
});
const AvatarImg = ({src, size=40, style={}, name}) => {
  const isImg = isImgAv(src);
  return isImg
    ? <img src={src} alt="avatar" onClick={ev=>openAvatar(ev,src,name)} style={{width:size,height:size,borderRadius:"50%",objectFit:"cover",cursor:"zoom-in",...style}} loading="lazy"/>
    : <span style={{fontSize:size*0.55,lineHeight:1,...style}}>{src||"🐾"}</span>;
};

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=Noto+Sans+Thai:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--tx);font-family:'IBM Plex Sans Thai','Noto Sans Thai',sans-serif;font-size:14px;line-height:1.6;-webkit-font-smoothing:antialiased}
::-webkit-scrollbar{width:4px}::-webkit-scrollbar-thumb{background:rgba(128,128,128,.2);border-radius:4px}
.card{background:var(--card);border:1px solid var(--br);border-radius:20px;backdrop-filter:blur(22px);box-shadow:var(--shadow,none)}
.card2{background:var(--card2);border:1px solid var(--br2);border-radius:14px;backdrop-filter:blur(16px);box-shadow:var(--shadow,none)}
input,select,textarea{background:var(--card2);border:1.5px solid var(--br2);color:var(--tx);padding:12px 14px;border-radius:14px;font-family:'IBM Plex Sans Thai','Noto Sans Thai',sans-serif;font-size:14px;width:100%;outline:none;transition:border .15s,box-shadow .15s}
input:focus,select:focus,textarea:focus{border-color:var(--acc);box-shadow:0 0 0 3px var(--accBg)}
input::placeholder,textarea::placeholder{color:var(--tx3)}
select option{background:var(--bg)}
button{cursor:pointer;font-family:'IBM Plex Sans Thai','Noto Sans Thai',sans-serif;border:none;border-radius:10px;transition:all .15s;font-size:14px;font-weight:500}
button:hover{filter:brightness(1.07);transform:translateY(-1px)}
button:active{transform:scale(.97) translateY(0)}
button:disabled{opacity:.45;transform:none;cursor:not-allowed;filter:none}
.pill{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:20px;font-size:11px;font-weight:600}
.fade{animation:fd .22s ease}
@keyframes fd{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
.spin{animation:sp .8s linear infinite}@keyframes sp{to{transform:rotate(360deg)}}
@keyframes shake{0%,100%{transform:translateX(0)}30%,70%{transform:translateX(-5px)}50%{transform:translateX(5px)}}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.4}}
@keyframes tvSnow{0%{transform:translate3d(0,-10px,0)}100%{transform:translate3d(var(--dx,12px),420px,0)}}
@keyframes tvSplashPop{0%{transform:scale(.5);opacity:0}100%{transform:scale(1);opacity:1}}
@keyframes tvSplashBar{0%{transform:scaleX(.04)}100%{transform:scaleX(1)}}
@keyframes pop{0%{transform:scale(.85) translateX(-50%);opacity:0}100%{transform:scale(1) translateX(-50%);opacity:1}}
table{border-collapse:collapse;width:100%}
th{padding:9px 14px;text-align:left;font-size:10px;letter-spacing:1.5px;text-transform:uppercase;color:var(--acc);background:var(--card2);border-bottom:1px solid var(--br);font-weight:700}
td{padding:10px 14px;font-size:13px;border-bottom:1px solid var(--br);color:var(--tx)}
tr:last-child td{border-bottom:none}
.empTbl td{padding-top:16px;padding-bottom:16px}
tr:hover td{background:var(--card2)}
input[type=range]{accent-color:var(--acc);background:transparent;border:none;padding:6px 0;cursor:pointer;width:100%}
input[type=time]{font-family:'JetBrains Mono',monospace;font-size:13px}
.lbl{font-size:11px;color:var(--tx2);display:block;margin-bottom:6px;font-weight:500}
.sec{font-size:10px;letter-spacing:2px;text-transform:uppercase;color:var(--acc);font-weight:700;margin-bottom:14px}
.mono{font-family:'JetBrains Mono',monospace}
`;

// ─── Toast ────────────────────────────────────────────────────────────────────
function Toast({msg}){
  if(!msg)return null;
  return(
    <div style={{position:"fixed",bottom:100,left:"50%",zIndex:9999,background:msg.ok?"var(--acc)":"var(--red)",backdropFilter:"blur(14px)",color:"#fff",padding:"11px 22px",borderRadius:50,fontSize:13,fontWeight:600,boxShadow:"0 8px 32px rgba(0,0,0,.2)",animation:"pop .2s ease",transform:"translateX(-50%)",width:"max-content",whiteSpace:"normal",wordBreak:"break-word",lineHeight:1.5,maxWidth:"88vw",textAlign:"center",display:"flex",alignItems:"center",gap:8}}>
      {msg.ok?"✓":"✗"} {msg.txt}
    </div>
  );
}
function Stat({label,value,color}){return(<div className="card2" style={{padding:"13px 8px",textAlign:"center"}}><div className="mono" style={{fontSize:22,fontWeight:700,color,lineHeight:1}}>{value}</div><div style={{fontSize:9,color:"var(--tx2)",marginTop:5,lineHeight:1.3}}>{label}</div></div>);}

// ─── Emoji Picker ─────────────────────────────────────────────────────────────
const AVATAR_CATS = {
  "🐾 สัตว์": ["🐶","🐱","🦊","🐰","🐹","🐼","🐨","🐯","🦁","🐮","🐸","🐺","🦝","🦔","🦋","🐢","🦜","🦮","🐩","🐈","🦄","🐇","🦦","🦥","🐿️","🦌","🦘","🐊","🐬","🦅","🦉"],
  "🩺 การแพทย์": ["🩺","💉","🩸","🧬","🔬","🧪","💊","🩻","🩹","🏥","🚑","🌡️","🦷","🦴","🫀","🫁","🧠","⚕️","🌿","🌱","🍃","☘️","💚","❤️‍🩹","🐾"],
  "😺 ใบหน้า": ["😺","😸","😹","😻","😼","😽","🙀","😿","😾","🐱","🦊","🐶","🐸","🐼","🐨","🐯","🦁","🐮","🐷","🐰","🐭","🐹","🐻","🐻‍❄️","🐧","🐦","🦆","🦉","🦇"],
  "✨ สัญลักษณ์": ["⭐","🌟","💫","✨","🌙","☀️","🌈","🔥","💎","👑","🎯","🏆","💪","🌸","🌺","🌻","🌹","🍀","🌊","⚡","🎪","🎨","🎭","🎬","🎵","🎶"],
};
// Legacy — used in AnimBG
const EA=["🐶","🐱","🦁","🐯","🐼","🦊","🐰","🦮","🐈","🦄","🐮","🐺","🩺","💉","🩻","🩹","💊","🧬","🌿","🌱","🍃","🐾","🐾","🐾"];
const EM=["🩺","💉","🩸","🧬","🔬","🧪","💊","🩻","🩹","🏥","🚑","🌡️","🦷","🦴","🫀","🫁","🧠","⚕️","🌿","🌱","🍃","☘️","💚","❤️‍🩹","🐾","✦","⭐"];
// Photo avatars — cute illustrated style using DiceBear
const AVATAR_STYLES = ["adventurer","avataaars","big-ears","bottts","croodles","fun-emoji","icons","identicon","initials","lorelei","micah","miniavs","open-peeps","personas","pixel-art","rings","shapes","thumbs"];
const AVATAR_SEEDS = ["Felix","Lily","Max","Luna","Charlie","Mia","Oliver","Zoe","Leo","Bella","Jasper","Cleo","Bear","Nova","Ace","Sky","Rio","Kira","Mochi","Coco","Taro","Hana","Sora","Yuki","Nala","Simba","Nemo","Dory","Bambi","Dumbo"];
const getAvatar = (style, seed) => `https://api.dicebear.com/9.x/${style}/svg?seed=${seed}&size=64&backgroundColor=transparent`;
function EmojiPicker({value,onChange,onClose}){
  const[cat,setCat]=useState("a");
  const[upErr,setUpErr]=useState("");
  const[upBusy,setUpBusy]=useState(false);
  const onFile=async ev=>{
    const file=ev.target.files?.[0]; ev.target.value="";
    if(!file)return;
    if(!file.type.startsWith("image/")){setUpErr("กรุณาเลือกไฟล์รูปภาพ");return;}
    setUpBusy(true);setUpErr("");
    try{ onChange(await imageFileToAvatar(file)); onClose(); }
    catch(e){ setUpErr(e.message||"อัปโหลดไม่สำเร็จ"); }
    setUpBusy(false);
  };
  const[avatarStyle,setAvatarStyle]=useState("adventurer");
  const list=cat==="a"?EA:EM;
  const isImgAvatar = value && value.startsWith("http");
  return(
    <div style={{position:"fixed",inset:0,zIndex:600,display:"flex",alignItems:"center",justifyContent:"center",padding:16,background:"rgba(0,0,0,.55)",backdropFilter:"blur(8px)"}} onClick={onClose}>
      <div style={{background:"var(--bg)",border:"1px solid var(--br2)",borderRadius:20,padding:18,width:"100%",maxWidth:360,maxHeight:"80vh",overflow:"auto",boxShadow:"0 24px 60px rgba(0,0,0,.3)"}} onClick={e=>e.stopPropagation()}>
        <div style={{display:"flex",justifyContent:"space-between",marginBottom:12}}>
          <span style={{fontSize:14,fontWeight:700,color:"var(--tx)"}}>เลือก Avatar</span>
          <button onClick={onClose} style={{background:"var(--card2)",color:"var(--tx2)",border:"1px solid var(--br)",padding:"3px 10px",fontSize:12,borderRadius:8}}>✕</button>
        </div>

        {/* Upload own photo */}
        <label style={{display:"flex",alignItems:"center",justifyContent:"center",gap:8,marginBottom:12,padding:"11px 14px",background:"linear-gradient(135deg,var(--acc),var(--acc2))",color:"#fff",borderRadius:12,fontSize:13,fontWeight:700,cursor:"pointer",opacity:upBusy?.6:1}}>
          <input type="file" accept="image/*" onChange={onFile} disabled={upBusy} style={{display:"none"}}/>
          {upBusy?"กำลังย่อรูป...":"📷 อัปโหลดรูปของฉัน"}
        </label>
        {upErr&&<div style={{fontSize:11,color:"var(--red)",marginTop:-6,marginBottom:10,textAlign:"center"}}>{upErr}</div>}

        {/* Category tabs */}
        <div style={{display:"flex",gap:5,marginBottom:12,overflowX:"auto",paddingBottom:2}}>
          {[["a","🐾 สัตว์"],["m","🩺 การแพทย์"],["p","🖼️ รูปภาพ"]].map(([k,l])=>(
            <button key={k} onClick={()=>setCat(k)} style={{flex:"0 0 auto",padding:"7px 12px",background:cat===k?"var(--accBg)":"var(--card2)",color:cat===k?"var(--acc)":"var(--tx2)",border:`1px solid ${cat===k?"var(--acc)":"var(--br)"}`,borderRadius:10,fontSize:12,fontWeight:600,whiteSpace:"nowrap"}}>{l}</button>
          ))}
        </div>

        {/* Emoji grid */}
        {(cat==="a"||cat==="m")&&(
          <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:6,maxHeight:220,overflowY:"auto"}}>
            {list.map((em,i)=>(
              <button key={i} onClick={()=>{onChange(em);onClose();}} style={{aspectRatio:"1",background:value===em?"var(--accBg)":"transparent",border:`1.5px solid ${value===em?"var(--acc)":"transparent"}`,borderRadius:10,fontSize:20,display:"flex",alignItems:"center",justifyContent:"center",padding:0}}>{em}</button>
            ))}
          </div>
        )}

        {/* Photo avatars */}
        {cat==="p"&&(
          <div>
            {/* Style selector */}
            <div style={{marginBottom:10}}>
              <div style={{fontSize:11,color:"var(--tx2)",marginBottom:6}}>สไตล์</div>
              <div style={{display:"flex",gap:5,overflowX:"auto",paddingBottom:4}}>
                {["adventurer","avataaars","big-ears","bottts","croodles","fun-emoji","lorelei","micah","open-peeps","pixel-art"].map(s=>(
                  <button key={s} onClick={()=>setAvatarStyle(s)} style={{flex:"0 0 auto",padding:"4px 10px",background:avatarStyle===s?"var(--accBg)":"var(--card2)",color:avatarStyle===s?"var(--acc)":"var(--tx2)",border:`1px solid ${avatarStyle===s?"var(--acc)":"var(--br)"}`,borderRadius:8,fontSize:10,whiteSpace:"nowrap"}}>{s}</button>
                ))}
              </div>
            </div>
            {/* Avatar grid */}
            <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8,maxHeight:240,overflowY:"auto"}}>
              {AVATAR_SEEDS.map((seed,i)=>{
                const url = getAvatar(avatarStyle,seed);
                return(
                  <button key={i} onClick={()=>{onChange(url);onClose();}} style={{aspectRatio:"1",background:value===url?"var(--accBg)":"var(--card2)",border:`2px solid ${value===url?"var(--acc)":"transparent"}`,borderRadius:12,display:"flex",alignItems:"center",justifyContent:"center",padding:4,overflow:"hidden",cursor:"pointer"}}>
                    <img src={url} alt={seed} style={{width:"100%",height:"100%",objectFit:"contain"}} loading="lazy"/>
                  </button>
                );
              })}
            </div>
            <div style={{fontSize:10,color:"var(--tx3)",marginTop:8,textAlign:"center"}}>รูปสร้างโดย DiceBear — ใช้งานฟรี</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── WeekSchedule Editor ──────────────────────────────────────────────────────
function WeekScheduleEditor({ value, onChange, globalSch }) {
  // value = object like {"1":{"s":"08:00","e":"17:00"}} or null
  const ws = value || {};
  const toggle = (dow) => {
    const next = { ...ws };
    if (next[String(dow)] !== undefined) {
      delete next[String(dow)]; // Remove = day off
    } else {
      // Add with default or global times
      next[String(dow)] = {
        s: globalSch?.startTime || "08:30",
        e: globalSch?.endTime   || "17:30",
      };
    }
    onChange(Object.keys(next).length > 0 ? next : null);
  };
  const setTime = (dow, field, val) => {
    const next = { ...ws, [String(dow)]: { ...(ws[String(dow)] || {}), [field]: val } };
    onChange(next);
  };
  const isActive = (dow) => ws[String(dow)] !== undefined;

  return (
    <div style={{minWidth:0}}>
      <label className="lbl">ตารางงานรายวัน (กดวันเพื่อเปิด/ปิด)</label>
      <div style={{display:"grid",gap:8}}>
        {DAYS_TH.map((d,i) => {
          const on = isActive(i);
          const config = ws[String(i)] || {};
          return (
            <div key={i} style={{display:"flex",minWidth:0,alignItems:"center",gap:10,padding:"10px 12px",background:on?"var(--accBg)":"var(--card2)",borderRadius:10,border:`1px solid ${on?"var(--acc)":"var(--br)"}`}}>
              <button onClick={()=>toggle(i)} style={{width:36,height:36,borderRadius:9,background:on?"var(--acc)":"rgba(128,128,128,.2)",color:on?"#fff":"var(--tx3)",border:"none",fontWeight:700,fontSize:12,flexShrink:0}}>
                {d}
              </button>
              {on ? (
                <div style={{display:"flex",gap:6,flex:1,minWidth:0,alignItems:"center"}}>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:10,color:"var(--tx3)",marginBottom:3}}>เวลาเข้า</div>
                    <input type="time" value={config.s||"08:30"} onChange={e=>setTime(i,"s",e.target.value)} style={{padding:"6px 8px",fontSize:13}}/>
                  </div>
                  <div style={{color:"var(--tx3)",fontSize:16,paddingTop:18}}>–</div>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:10,color:"var(--tx3)",marginBottom:3,whiteSpace:"nowrap"}}>เวลาออก{config.s&&config.e?<span style={{color:"var(--tx2)"}}> · {hm(timeToMins(config.e)-timeToMins(config.s))} ชม.</span>:null}</div>
                    <input type="time" value={config.e||"17:30"} onChange={e=>setTime(i,"e",e.target.value)} style={{padding:"6px 8px",fontSize:13}}/>
                  </div>
                </div>
              ) : (
                <span style={{fontSize:12,color:"var(--tx3)"}}>วันหยุด</span>
              )}
            </div>
          );
        })}
      </div>
      {Object.keys(ws).length === 0 && (
        <div style={{marginTop:8,fontSize:11,color:"var(--tx3)"}}>ปล่อยว่าง = ใช้ตารางงาน Default</div>
      )}
    </div>
  );
}

// ─── App ──────────────────────────────────────────────────────────────────────
export default function App() {
  const [employees,setEmp]    = useState([]);
  const [shifts,   setShifts] = useState([]);
  const [records,  setRec]    = useState({});
  const [location, setLoc]    = useState(null);
  const [gSch,     setGSch]   = useState(null);
  const [clinic,   setClinic] = useState(null);
  const [user,     setUser]   = useState(null);
  const [view,     setView]   = useState("board"); // เริ่มที่หน้าสถานะทีมก่อน
  const [loading,  setLoad]   = useState(true);
  const [splashOn, setSplashOn] = useState(true);
  const [splashFade, setSplashFade] = useState(false);
  const [splashMin, setSplashMin] = useState(false);
  useEffect(()=>{ const t=setTimeout(()=>setSplashMin(true),SPLASH_MS); return()=>clearTimeout(t); },[]);
  useEffect(()=>{ if(!splashOn||loading||!splashMin) return; setSplashFade(true); const t=setTimeout(()=>setSplashOn(false),450); return()=>clearTimeout(t); },[loading,splashMin,splashOn]);
  const skipSplash = ()=>{ if(!loading){ setSplashMin(true); } };
  const [err,      setErr]    = useState("");
  const [toast,    setToast]  = useState(null);
  const th = THEMES[0];
  const showToast = useCallback((ok,txt)=>{ setToast({ok,txt}); setTimeout(()=>setToast(null),ok?4000:9000); },[]);

  const loadAll = useCallback(async()=>{
    setLoad(true); setErr("");
    const [er,rr,cr,sr] = await Promise.all([call("getEmployees"),call("getRecords"),call("getConfig"),call("getShifts")]);
    if(!er.success){ setErr("เชื่อมต่อไม่สำเร็จ: " + (er.message||"ไม่ทราบสาเหตุ")); setLoad(false); return; }
    setEmp(er.data||[]);
    if(rr.success) setRec(rr.data||{});
    if(cr.success){ setLoc(cr.data?.location||null); setGSch(cr.data?.schedule||null); setClinic(cr.data?.clinic||null); }
    if(sr.success){ setShifts(sr.data||[]); setShiftsMap(sr.data||[]); }
    setLoad(false);
  },[]);

  useEffect(()=>{ loadAll(); },[]);

  // Soft reload records only (no full reload)
  const reloadRec = useCallback(async()=>{
    const r = await call("getRecords");
    if(r.success) setRec(r.data||{});
  },[]);
  const reloadShifts = useCallback(async()=>{
    const r = await call("getShifts");
    if(r.success){ setShifts(r.data||[]); setShiftsMap(r.data||[]); }
  },[]);
  const reloadEmp = useCallback(async()=>{
    const r = await call("getEmployees");
    if(r.success) setEmp(r.data||[]);
  },[]);

  const [showBday, setShowBday] = useState(false);
  const [showXmas, setShowXmas] = useState(false);
  const [bdayUser, setBdayUser] = useState(null);

  const login = u => {
    // Check birthday
    if (u.birthday) {
      const todayFull = new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Bangkok"}); // "yyyy-MM-dd"
      const today_md  = todayFull.slice(5);           // "MM-DD"
      const bday_clean = String(u.birthday).trim();   // normalize
      const bday_md   = bday_clean.length >= 7 ? bday_clean.slice(5,10) : ""; // "MM-DD"
      console.log("[Birthday check]", u.name, "bday:", bday_clean, "bday_md:", bday_md, "today_md:", today_md);
      if (bday_md && today_md === bday_md) {
        const birthYear = parseInt(bday_clean.slice(0,4));
        const age = !isNaN(birthYear) && birthYear > 1900 ? new Date().getFullYear() - birthYear : null;
        setBdayUser({...u, _age: age});
        setShowBday(true);
      }
    }
    { // ป๊อปอัพคริสต์มาส 24–25 ธ.ค. วันละครั้งต่อเครื่อง
      const x = xmasInfo();
      if (x.isDay || x.eve) {
        try {
          const k = "tv_xmas_"+(x.isDay?"25":"24");
          if (!localStorage.getItem(k)) { localStorage.setItem(k,"1"); setShowXmas(true); }
        } catch { setShowXmas(true); }
      }
    }
    setUser(u); setView(u.role==="admin"?"admin":"dash");
  };
  const logout = () => { setUser(null); setView("login"); };

  const ws = { ...TV(xmasInfo().on?{...th,...XMAS_HDR}:th), minHeight:"100vh", position:"relative", background:"var(--bg)", color:"var(--tx)" };

  if(loading) return(
    <div style={ws}>
      <style>{CSS}</style>
      <Splash/>
    </div>
  );

  return(
    <div style={ws}>
      <style>{CSS}</style>
      {splashOn && <Splash fade={splashFade} intro={false} onSkip={skipSplash}/>}
      <Toast msg={toast}/>
      <AvatarViewer/>
      {showBday && bdayUser && (
        <BirthdayPopup name={bdayUser.name} avatar={bdayUser.avatar} age={bdayUser._age}
          onClose={()=>setShowBday(false)}/>
      )}
      {showXmas && <XmasPopup name={user?.name} onClose={()=>setShowXmas(false)}/>}
      <div style={{position:"relative",zIndex:1}}>
        {view==="board" && <PublicBoard employees={employees} records={records} gSch={gSch} clinic={clinic} onLogin={()=>setView("login")}/>}
        {view==="login" && <Login employees={employees} err={err} clinic={clinic} onLogin={login} onRetry={loadAll} onBoard={()=>setView("board")}/>}
        {view==="dash"  && <Dash  solid={true} user={user} empList={employees} records={records} location={location} gSch={gSch} clinic={clinic} setRec={setRec} onReloadRec={reloadRec} onReloadEmp={reloadEmp} onReloadShifts={reloadShifts} onLogout={logout} showToast={showToast}/>}
        {view==="admin" && <AdminPanel user={user} employees={employees} records={records} shifts={shifts} location={location} gSch={gSch} clinic={clinic} onReloadAll={loadAll} onReloadRec={reloadRec} onLogout={logout} showToast={showToast}/>}
      </div>
    </div>
  );
}

// ─── Public Status Board (ไม่ต้อง login) ────────────────────────────────────────
function PublicBoard({ employees, records, gSch, clinic, onLogin, embedded }) {
  const [now, setNow] = useState(new Date());
  const [flt, setFlt] = useState("all");
  useEffect(()=>{
    const t=setInterval(()=>setNow(new Date()),1000);
    return()=>clearInterval(t);
  },[]);
  const staff = employees.filter(e => e.role !== "admin");
  const tod   = today();

  const getStatus = (e) => {
    const r = records[tod]?.[e.id];
    const s = getTodaySchedule(e, gSch);
    if (!r?.checkIn)           return { type:"absent",  label:"ยังไม่เข้างาน", color:"var(--tx3)",    bg:"var(--card2)",     icon:"⬜" };
    if (r?.breakStart && !r?.breakEnd && !r?.checkOut) {
      const mins = dm(r.breakStart, now.toISOString());
      const limit = s?.breakLimitMins ?? 60;
      const over  = mins != null && mins > limit;
      return { type:"break", label:`☕ พักอยู่ ${mins!=null?hm(mins):""}${over?" ⚠":""}`, color: over?"var(--red)":"var(--yellow)", bg:"var(--yellowBg)", icon:"☕" };
    }
    if (r?.checkOut)           return { type:"done",    label:"เลิกงานแล้ว",   color:"var(--tx2)",    bg:"var(--card2)",     icon:"✅" };
    return                          { type:"working", label:"กำลังทำงาน",   color:"var(--acc)",    bg:"var(--accBg)",     icon:"🟢" };
  };

  const groups = {
    working: staff.filter(e=>getStatus(e).type==="working"),
    break:   staff.filter(e=>getStatus(e).type==="break"),
    done:    staff.filter(e=>getStatus(e).type==="done"),
    absent:  staff.filter(e=>getStatus(e).type==="absent"),
  };

  return(
    <div style={embedded?{}:{maxWidth:480,margin:"0 auto",padding:"0 14px 90px",minHeight:"100vh"}}>
      {/* Header */}
      {!embedded&&<div style={{background:"var(--hdrBg)",color:"var(--hdrTx)",borderRadius:"0 0 32px 32px",padding:"28px 22px 64px",margin:"0 -14px",display:"flex",flexDirection:"column",gap:6}}>
        <div style={{fontSize:13,color:"var(--hdrTx2)"}}>{BRAND_FULL} · {now.toLocaleDateString("th-TH",{weekday:"long",day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Bangkok"})}</div>
        <div style={{fontSize:24,fontWeight:700}}>สถานะทีมงาน</div>
      </div>}

      {/* Summary card */}
      <div className="card" style={{margin:embedded?"0 0 14px":"-44px 4px 14px",padding:14,display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:8,boxShadow:"var(--shadow2)"}}>
        {[
          {n:groups.working.length,l:"ทำงาน",c:"var(--acc)"},
          {n:groups.break.length,l:"พัก",c:"var(--yellow)"},
          {n:groups.done.length,l:"เลิกงาน",c:"var(--tx2)"},
          {n:groups.absent.length,l:"ยังไม่เข้า",c:"var(--tx2)"},
        ].map((p,i)=>(
          <div key={i} style={{textAlign:"center",padding:"6px 0"}}>
            <div style={{fontSize:26,fontWeight:700,color:p.c,lineHeight:1.1}}>{p.n}</div>
            <div style={{fontSize:12,color:"var(--tx2)"}}>{p.l}</div>
          </div>
        ))}
      </div>

      {/* Filter chips */}
      <div style={{display:"flex",gap:8,overflowX:"auto",marginBottom:12,paddingBottom:2}}>
        {[["all","ทั้งหมด"],["working","ทำงาน"],["break","พัก"],["done","เลิกงาน"],["absent","ยังไม่เข้า"]].map(([k,lb])=>(
          <button key={k} onClick={()=>setFlt(k)} aria-pressed={flt===k} style={{flexShrink:0,minHeight:44,padding:"0 16px",borderRadius:999,fontSize:14,fontWeight:600,background:flt===k?"var(--hdrBg)":"var(--card)",color:flt===k?"var(--hdrTx)":"var(--tx)",border:"none",boxShadow:flt===k?"0 6px 14px rgba(15,42,67,.25)":"0 2px 6px rgba(15,42,67,.08)"}}>{lb}</button>
        ))}
      </div>

      {/* List */}
      <div className="card" style={{overflow:"hidden"}}>
        {(()=>{
          const PILL = {
            working:{l:"ทำงาน",   bg:"var(--accBg)",    fg:"var(--acc)"},
            break:  {l:"พัก",     bg:"var(--yellowBg)", fg:"var(--yellow)"},
            done:   {l:"เลิกงาน", bg:"var(--card2)",    fg:"var(--tx2)"},
            absent: {l:"ยังไม่เข้า",bg:"var(--card2)",  fg:"var(--tx2)"},
          };
          const rows = ["working","break","done","absent"].flatMap(k=>groups[k].map(e=>({e,k}))).filter(x=>flt==="all"||flt===x.k);
          if(rows.length===0) return <div style={{padding:30,textAlign:"center",color:"var(--tx3)",fontSize:13}}>ไม่มีรายการ</div>;
          return rows.map(({e,k},i)=>{
            const st = getStatus(e);
            const r  = records[tod]?.[e.id];
            const pl = PILL[k];
            const line = k==="break" ? st.label.replace("☕ ","") : k==="absent" ? "—" : `เข้า ${ft(r?.checkIn)}${r?.checkOut?` · ออก ${ft(r.checkOut)}`:""}`;
            return(
              <div key={e.id} style={{display:"flex",alignItems:"center",gap:12,padding:"10px 16px",borderBottom:i<rows.length-1?"1px solid var(--br)":"none"}}>
                <div style={{flexShrink:0}}><AvatarImg src={e.avatar} size={40} name={e.name}/></div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:15,fontWeight:600,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{e.name}</div>
                  <div style={{fontSize:12,color:"var(--tx2)"}}>{e.position||""}{e.department?` · ${e.department}`:""}</div>
                </div>
                <div style={{flexShrink:0,textAlign:"right"}}>
                  <div style={{display:"inline-block",padding:"4px 10px",borderRadius:999,fontSize:12,fontWeight:600,background:pl.bg,color:pl.fg}}>{pl.l}</div>
                  <div style={{fontSize:11,color:"var(--tx2)",marginTop:3,fontVariantNumeric:"tabular-nums"}}>{line}</div>
                </div>
              </div>
            );
          });
        })()}
      </div>

      {/* Login button */}
      {!embedded&&<div style={{position:"fixed",bottom:20,left:"50%",transform:"translateX(-50%)",zIndex:50}}>
        <button onClick={onLogin} style={{background:"var(--hdrBg)",color:"var(--hdrTx)",border:"none",height:48,padding:"0 28px",borderRadius:999,fontSize:15,fontWeight:600,boxShadow:"0 10px 20px rgba(15,42,67,.28)"}}>
          เข้าสู่ระบบ
        </button>
      </div>}
    </div>
  );
}



// ─── Birthday Popup ─────────────────────────────────────────────────────────────
function BirthdayPopup({ name, avatar, age, onClose }) {
  useEffect(()=>{ const t=setTimeout(onClose, 12000); return()=>clearTimeout(t); },[]);
  return(
    <div style={{position:"fixed",inset:0,zIndex:800,display:"flex",alignItems:"center",justifyContent:"center",padding:20,background:"rgba(0,0,0,.65)",backdropFilter:"blur(10px)",animation:"fd .3s ease"}}
      onClick={onClose}>
      <div className="card" style={{maxWidth:340,width:"100%",padding:"32px 28px",textAlign:"center",borderColor:"rgba(255,215,0,.4)",boxShadow:"0 0 60px rgba(255,200,0,.25)",animation:"pop .4s ease"}}
        onClick={e=>e.stopPropagation()}>
        {/* Confetti dots */}
        {["🎉","🎊","🎈","✨","🥳","🎁","⭐","🎀"].map((em,i)=>(
          <span key={i} style={{position:"absolute",fontSize:20,
            top:`${10+Math.random()*80}%`,left:`${5+i*12}%`,
            animation:`fd ${0.3+i*0.15}s ease`,opacity:0.8}}>{em}</span>
        ))}
        {/* Avatar */}
        <div style={{fontSize:64,marginBottom:8,animation:"pop .5s ease"}}><AvT v={avatar} name={name}/></div>
        {/* Title */}
        <div style={{fontSize:28,marginBottom:4}}>🎂</div>
        <div style={{fontSize:22,fontWeight:800,color:"var(--tx)",marginBottom:6}}>สุขสันต์วันเกิด!</div>
        <div style={{fontSize:16,color:"var(--acc)",fontWeight:700,marginBottom:4}}>🎉 {name} 🎉</div>
        {age&&<div style={{fontSize:13,color:"var(--tx2)",marginBottom:16}}>ครบรอบ {age} ปี 🎈</div>}
        {!age&&<div style={{marginBottom:16}}/>}
        <div style={{fontSize:13,color:"var(--tx2)",lineHeight:1.8,marginBottom:20}}>
          ขอให้มีความสุขมากๆ<br/>สุขภาพแข็งแรง และทำงานสนุกนะครับ 🐾
        </div>
        <button onClick={onClose}
          style={{background:"linear-gradient(135deg,#f59e0b,#ef4444)",color:"#fff",
            padding:"10px 28px",borderRadius:50,fontWeight:700,fontSize:14,
            boxShadow:"0 4px 20px rgba(245,158,11,.4)"}}>
          ขอบคุณ 🥰
        </button>
        <div style={{marginTop:10,fontSize:10,color:"var(--tx3)"}}>ปิดอัตโนมัติใน 12 วินาที</div>
      </div>
    </div>
  );
}

// ─── Birthday Popup ─────────────────────────────────────────────────────────────

const _ico = (d) => (<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>);
const IC_IN    = _ico(<><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="M10 17l5-5-5-5"/><path d="M15 12H3"/></>);
const IC_BREAK = _ico(<><path d="M17 8h1a4 4 0 0 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z"/><path d="M6 1v3M10 1v3M14 1v3"/></>);
const IC_PLAY  = _ico(<path d="M6 4l14 8-14 8z"/>);
const NAV_PATHS = {
  checkin: <><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/></>,
  leave:   <><path d="M9 3h6a1 1 0 0 1 1 1v1H8V4a1 1 0 0 1 1-1z"/><path d="M16 5h2a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h2"/><path d="M9 12h6M9 16h4"/></>,
  schedule:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/></>,
  history: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  team:    <><path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M21 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></>,
  profile: <><circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/></>,
};
const IC_OUT   = _ico(<><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></>);

function Login({employees,err,clinic,onLogin,onRetry,onBoard}){
  const xm = xmasInfo();
  const SK_ID  = "tv_id";
  const SK_PIN = "tv_pin";
  const SK_REM = "tv_remember";
  const ls = (k,d="")=>{ try{ return localStorage.getItem(k)||d; }catch{return d;} };
  const lsSet = (k,v)=>{ try{ localStorage.setItem(k,v); }catch{} };
  const lsDel = (k)=>{ try{ localStorage.removeItem(k); }catch{} };

  const remembered = ls(SK_REM)==="1";
  const[id,setId]       = useState(()=>ls(SK_ID,""));
  const[pin,setPin]     = useState(()=>remembered ? ls(SK_PIN,"") : "");
  const[remember,setRemember] = useState(remembered);
  const[showPin,setShowPin]   = useState(false);
  const[error,setError] = useState("");
  const[shake,setShake] = useState(false);
  const[now,setNow]     = useState(new Date());
  const[busy,setBusy]   = useState(false);
  const pinRef = useRef(null);

  useEffect(()=>{
    // Auto-focus PIN if ID already filled
    if(id && pinRef.current) setTimeout(()=>pinRef.current?.focus(),100);
    const t=setInterval(()=>setNow(new Date()),1000);
    return()=>clearInterval(t);
  },[]);

  const handleId=(v)=>{
    const uid=v.toUpperCase();
    setId(uid);
    lsSet(SK_ID,uid);
    // If switching user, clear saved PIN for security
    if(uid!==ls(SK_ID)) { setPin(""); lsDel(SK_PIN); }
  };

  const handleRemember=(checked)=>{
    setRemember(checked);
    lsSet(SK_REM, checked?"1":"0");
    if(!checked){ lsDel(SK_PIN); } // Clear saved PIN immediately when unchecked
  };

  // ✅ ตรวจ PIN ที่ฝั่ง backend แทนการเทียบจาก employees array ในเครื่อง (กัน PIN หลุด)
  const go=async()=>{
    const uid=id.trim().toUpperCase();
    if(!uid||!pin){ setError("กรอกรหัสพนักงานและ PIN ให้ครบ"); return; }
    setBusy(true); setError("");
    const r = await call("login",{id:uid,pin});
    setBusy(false);
    if(r.success && r.user){
      lsSet(SK_ID,uid);
      if(remember){ lsSet(SK_PIN,pin); lsSet(SK_REM,"1"); }
      else { lsDel(SK_PIN); lsSet(SK_REM,"0"); }
      onLogin(r.user);
    } else {
      setError(r.message||"รหัสพนักงานหรือ PIN ไม่ถูกต้อง");
      setPin("");
      if(remember){ lsDel(SK_PIN); } // Clear wrong PIN from storage
      setShake(true); setTimeout(()=>setShake(false),500);
      setTimeout(()=>pinRef.current?.focus(),100);
    }
  };

  return(
    <div style={{minHeight:"100vh",display:"flex",flexDirection:"column",alignItems:"center",paddingBottom:24}}>
      <div style={{width:"100%",maxWidth:440,animation:shake?"shake .4s":""}}>
        {/* Brand */}
        <div style={{background:"var(--hdrBg)",color:"var(--hdrTx)",borderRadius:"0 0 32px 32px",padding:"40px 22px 92px",textAlign:"center",border:"1px solid var(--br)",borderTop:"none",backdropFilter:"blur(18px)",position:"relative",overflow:"hidden"}}>
          {xm.on&&<Snowfall/>}
          <div style={{display:"flex",justifyContent:"center",margin:"0 auto 12px",position:"relative"}}><BrandLogo size={84} xmas={xm.on}/></div>
          <div style={{fontSize:12,letterSpacing:".32em",textIndent:".32em",fontWeight:600,color:"var(--hdrTx2)",marginBottom:2}}>{BRAND_TYPE}</div>
          <div style={{fontSize:22,fontWeight:700,color:"var(--hdrTx)"}}>{BRAND_NAME}</div>
          <div style={{color:"var(--hdrTx2)",fontSize:12,marginTop:3}}>ระบบลงเวลาพนักงาน · Staff Portal</div>
          {xm.on&&<div style={{display:"inline-block",marginTop:12,padding:"6px 16px",borderRadius:999,background:"rgba(255,255,255,.16)",border:"1px solid rgba(255,255,255,.35)",fontSize:13,fontWeight:700,color:"#fff"}}>
            {xm.isDay?"🎄 สุขสันต์วันคริสต์มาส! Merry Christmas 🎅":xm.eve?"🎄 คืนนี้คริสต์มาสอีฟ 🎁":`🎅 อีก ${xm.left} วันถึงคริสต์มาส 🎄`}
          </div>}
          <div className="mono" style={{fontSize:40,fontWeight:600,color:"var(--hdrTx)",marginTop:16,letterSpacing:3,lineHeight:1}}>
            {now.toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:"Asia/Bangkok"})}
          </div>
          <div style={{color:"var(--hdrTx2)",fontSize:12,marginTop:6}}>{now.toLocaleDateString("th-TH",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Bangkok"})}</div>
        </div>

        <div className="card" style={{padding:"22px 20px 20px",position:"relative",overflow:"visible",margin:"-60px 18px 0",boxShadow:"var(--shadow2)"}}>
          {err&&<div style={{background:"var(--redBg)",border:"1px solid var(--red)",borderRadius:10,padding:"10px 14px",marginBottom:16,fontSize:12,color:"var(--red)",display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
            <span>⚠ {err}</span>
            <button onClick={onRetry} style={{background:"none",color:"var(--acc)",border:"1px solid var(--acc)",padding:"3px 10px",fontSize:11,borderRadius:7,flexShrink:0}}>ลองใหม่</button>
          </div>}

          {/* Employee selector — show avatar+name if found */}
          {(()=>{
            const found = employees.find(e=>e.id===id.trim().toUpperCase());
            return found ? (
              <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 12px",background:"var(--accBg)",border:"1px solid var(--acc)50",borderRadius:10,marginBottom:12}}>
                <span style={{fontSize:24}}><AvT v={found.avatar} name={found.name}/></span>
                <div style={{flex:1}}>
                  <div style={{fontWeight:700,fontSize:14,color:"var(--tx)"}}>{found.name}</div>
                  <div style={{fontSize:11,color:"var(--tx2)"}}>{found.position||found.id}{found.department?` · ${found.department}`:""}</div>
                </div>
                <button onClick={()=>{setId("");setPin("");lsDel(SK_PIN);setTimeout(()=>document.getElementById("tv-id-input")?.focus(),50);}} style={{background:"var(--card2)",color:"var(--tx3)",border:"1px solid var(--br)",padding:"4px 10px",fontSize:11,borderRadius:7}}>เปลี่ยน</button>
              </div>
            ) : (
              <div style={{marginBottom:12}}>
                <label className="lbl">รหัสพนักงาน</label>
                <input id="tv-id-input" placeholder="เช่น MAX01" value={id} onChange={e=>handleId(e.target.value)} onKeyDown={e=>e.key==="Enter"&&pinRef.current?.focus()} style={{textTransform:"uppercase",fontSize:15,letterSpacing:1}} autoComplete="username" list="emp-list"/>
                <datalist id="emp-list">
                  {employees.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}
                </datalist>
              </div>
            );
          })()}

          {/* PIN field */}
          <div style={{marginBottom:6}}>
            <label className="lbl" htmlFor="tv-pin-input">รหัส PIN</label>
            <div style={{position:"relative"}}>
              <input
                id="tv-pin-input"
                ref={pinRef}
                type={showPin?"text":"password"}
                placeholder="กรอกรหัส PIN"
                value={pin}
                onChange={e=>setPin(e.target.value)}
                onKeyDown={e=>e.key==="Enter"&&go()}
                style={{fontSize:16,paddingRight:52,height:48}}
                autoComplete={remember?"current-password":"off"}
                autoCapitalize="none" autoCorrect="off" spellCheck={false}
              />
              <button
                onClick={()=>setShowPin(!showPin)}
                aria-label={showPin?"ซ่อน PIN":"แสดง PIN"}
                style={{position:"absolute",right:2,top:2,width:44,height:44,background:"none",color:"var(--tx2)",borderRadius:12,display:"flex",alignItems:"center",justifyContent:"center"}}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {showPin
                    ? <><path d="M17.9 17.9A10.1 10.1 0 0 1 12 19c-6.4 0-10-7-10-7a18 18 0 0 1 4.1-5.1M9.9 5.2A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a18 18 0 0 1-2.2 3.2"/><path d="M1 1l22 22"/></>
                    : <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></>}
                </svg>
              </button>
            </div>
            <div style={{fontSize:12,color:"var(--tx2)",marginTop:6}}>ใช้ตัวอักษรภาษาอังกฤษและตัวเลขได้</div>
          </div>

          {/* Remember me */}
          <label style={{display:"flex",alignItems:"center",gap:10,minHeight:44,marginBottom:10,cursor:"pointer",userSelect:"none",fontSize:14,color:"var(--tx)"}}>
            <input type="checkbox" checked={remember} onChange={e=>handleRemember(e.target.checked)} style={{width:20,height:20,padding:0,margin:0,accentColor:"var(--acc)",cursor:"pointer",flexShrink:0}}/>
            <span>จดจำรหัสไว้ในเครื่องนี้</span>
          </label>

          {error&&<div style={{background:"var(--redBg)",border:"1px solid var(--red)50",borderRadius:9,padding:"10px 14px",marginBottom:14,fontSize:13,color:"var(--red)"}}>✗ {error}</div>}

          <button onClick={go} disabled={busy} style={{width:"100%",height:52,background:"var(--acc)",color:"#fff",fontWeight:600,fontSize:17,borderRadius:16,boxShadow:"0 10px 20px rgba(11,122,117,.32)"}}>
            {busy?"กำลังตรวจสอบ...":"เข้าสู่ระบบ →"}
          </button>
          <button onClick={onBoard} style={{width:"100%",minHeight:46,background:"transparent",color:"var(--acc)",border:"none",borderRadius:12,fontSize:14,fontWeight:600,marginTop:6}}>
            ดูสถานะทีมงาน (ไม่ต้องเข้าสู่ระบบ)
          </button>

          {employees.length===0&&<div style={{marginTop:12,textAlign:"center",fontSize:11,color:"var(--tx3)"}}>⚠ ไม่พบข้อมูลพนักงาน</div>}

          {/* Security note */}
          {remember&&<div style={{marginTop:12,fontSize:10,color:"var(--tx3)",textAlign:"center",lineHeight:1.6}}>
            🔒 PIN จะถูกเก็บในอุปกรณ์นี้เท่านั้น — อย่าใช้กับอุปกรณ์สาธารณะ
          </div>}
        </div>
        <div style={{padding:"16px 22px 0",textAlign:"center",fontSize:13,color:"var(--tx2)"}}>ลืม PIN? ติดต่อแอดมินเพื่อรีเซ็ต</div>
      </div>
    </div>
  );
}

// ─── Dash ─────────────────────────────────────────────────────────────────────
// ─── HolidayCalendar — ปฏิทินลิสต์ "ใครลาวันไหน" ─────────────────────────────
function HolidayCalendar({ records, employees, gSch }) {
  const yr = today().slice(0,7).slice(0,4);
  const [filterMonth, setFilterMonth] = useState(today().slice(0,7));
  const [filterType, setFilterType]   = useState("all");

  // รวม record ทุกคนที่มีการลา
  const allLeaves = Object.entries(records)
    .flatMap(([date, day]) =>
      Object.entries(day)
        .filter(([, r]) => r.leaveType)
        .map(([empId, r]) => ({ date, empId, ...r }))
    )
    .filter(r => r.date.startsWith(filterMonth))
    .filter(r => filterType === "all" || r.leaveType === filterType)
    .sort((a, b) => a.date.localeCompare(b.date));

  // นับรายเดือน แยกประเภท
  const countByType = (type) =>
    allLeaves.filter(r => r.leaveType === type && r.leaveStatus !== "rejected").length;

  const TYPE_LABEL = {
    sick:    { l:"🤒 ลาป่วย",     col:"var(--red)",    bg:"var(--redBg)"    },
    personal:{ l:"📝 ลากิจ",      col:"var(--purple)", bg:"var(--purpleBg)" },
    vacation:{ l:"🌴 ลาพักร้อน",  col:"var(--acc)",    bg:"var(--accBg)"    },
    holiday: { l:"🎌 นักขัตฤกษ์", col:"var(--orange)", bg:"var(--orangeBg)" },
  };
  const STATUS_STYLE = {
    pending:  { l:"⏳ รอ",     col:"var(--yellow)", bg:"var(--yellowBg)" },
    approved: { l:"✓ อนุมัติ", col:"var(--acc)",    bg:"var(--accBg)"    },
    rejected: { l:"✗ ปฏิเสธ",  col:"var(--red)",    bg:"var(--redBg)"    },
  };

  // Holiday stats ของเดือนนี้
  const holidayYear = Object.entries(records)
    .flatMap(([date, day]) =>
      Object.entries(day)
        .filter(([, r]) => r.leaveType === "holiday" && r.date?.startsWith(yr))
        .map(([empId, r]) => ({ date, empId, ...r }))
    );

  return (
    <div>
      {/* Summary pills */}
      <div style={{display:"flex",gap:8,marginBottom:14,flexWrap:"wrap"}}>
        {Object.entries(TYPE_LABEL).map(([k,v])=>(
          <span key={k} className="pill" style={{background:v.bg,color:v.col,border:`1px solid ${v.col}30`,fontSize:12,padding:"5px 12px"}}>
            {v.l} {countByType(k)} วัน
          </span>
        ))}
      </div>

      {/* นักขัตฤกษ์ Summary รายคน */}
      <div className="card" style={{padding:"14px 16px",marginBottom:12}}>
        <div className="sec" style={{marginBottom:10}}>🎌 สรุปลานักขัตฤกษ์ปีนี้ (สูงสุด 13 วัน/คน)</div>
        <div style={{display:"grid",gap:7}}>
          {employees.filter(e=>e.role!=="admin").map(emp=>{
            const used = holidayYear.filter(r=>r.empId===emp.id && r.leaveStatus!=="rejected").length;
            const left = Math.max(0, 13 - used);
            const pct  = Math.min(100, (used/13)*100);
            return(
              <div key={emp.id} style={{display:"flex",alignItems:"center",gap:10}}>
                <span style={{fontSize:18,flexShrink:0}}><AvT v={emp.avatar} name={emp.name}/></span>
                <div style={{width:80,fontSize:12,color:"var(--tx)",flexShrink:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{emp.name}</div>
                <div style={{flex:1,height:14,background:"var(--card2)",borderRadius:7,overflow:"hidden"}}>
                  <div style={{height:"100%",width:`${pct}%`,background:pct>=100?"var(--red)":"var(--orange)",borderRadius:7,transition:"width .4s ease"}}/>
                </div>
                <div style={{fontSize:11,color:pct>=100?"var(--red)":"var(--tx2)",fontWeight:600,minWidth:44,textAlign:"right"}}>{used}/13 วัน</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filter bar */}
      <div style={{display:"flex",gap:8,marginBottom:12,flexWrap:"wrap",alignItems:"center"}}>
        <input type="month" value={filterMonth} onChange={e=>setFilterMonth(e.target.value)} style={{width:160}}/>
        <select value={filterType} onChange={e=>setFilterType(e.target.value)} style={{flex:1,minWidth:120}}>
          <option value="all">📋 ทุกประเภท</option>
          <option value="holiday">🎌 นักขัตฤกษ์</option>
          <option value="sick">🤒 ลาป่วย</option>
          <option value="personal">📝 ลากิจ</option>
          <option value="vacation">🌴 ลาพักร้อน</option>
        </select>
      </div>

      {/* รายการลิสต์เรียงวันที่ */}
      <div className="card" style={{overflow:"hidden"}}>
        {allLeaves.length===0
          ? <div style={{padding:40,textAlign:"center",color:"var(--tx3)",fontSize:14}}>📅 ไม่มีการลาในเดือนนี้</div>
          : (()=>{
              // group by date
              const grouped = {};
              allLeaves.forEach(r=>{
                if(!grouped[r.date]) grouped[r.date]=[];
                grouped[r.date].push(r);
              });
              return Object.entries(grouped).map(([date, recs])=>(
                <div key={date}>
                  {/* Date header */}
                  <div style={{padding:"8px 16px",background:"var(--card2)",borderBottom:"1px solid var(--br)",display:"flex",alignItems:"center",gap:8}}>
                    <span style={{fontSize:13,fontWeight:700,color:"var(--acc)"}}>{fd(date)}</span>
                    <span style={{fontSize:11,color:"var(--tx3)"}}>
                      {new Date(date+"T12:00:00").toLocaleDateString("th-TH",{weekday:"long",timeZone:"Asia/Bangkok"})}
                    </span>
                    <span className="pill" style={{background:"var(--accBg)",color:"var(--acc)",fontSize:10,marginLeft:"auto"}}>{recs.length} คน</span>
                  </div>
                  {/* รายชื่อ */}
                  {recs.map((r,i)=>{
                    const emp = employees.find(e=>e.id===r.empId);
                    const tl  = TYPE_LABEL[r.leaveType]||{l:r.leaveType,col:"var(--tx2)",bg:"var(--card2)"};
                    const sl  = STATUS_STYLE[r.leaveStatus||"pending"];
                    return(
                      <div key={i} style={{padding:"10px 16px",borderBottom:"1px solid var(--br)",display:"flex",alignItems:"center",gap:12}}>
                        <span style={{fontSize:20,flexShrink:0}}><AvT v={emp?.avatar} name={emp?.name}/></span>
                        <div style={{flex:1}}>
                          <div style={{fontWeight:600,fontSize:13,color:"var(--tx)"}}>{emp?.name||r.empId}</div>
                          {r.leaveReason&&<div style={{fontSize:11,color:"var(--tx2)",marginTop:2}}>เหตุผล: {r.leaveReason}</div>}
                        </div>
                        <div style={{display:"flex",gap:5,flexShrink:0,flexWrap:"wrap",justifyContent:"flex-end"}}>
                          <span className="pill" style={{background:tl.bg,color:tl.col,fontSize:10}}>{tl.l}</span>
                          <span className="pill" style={{background:sl.bg,color:sl.col,fontSize:10}}>{sl.l}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ));
            })()
        }
      </div>
    </div>
  );
}

function Dash({solid,user,empList,records,location,gSch,clinic,setRec,onReloadRec,onReloadEmp,onReloadShifts,onLogout,showToast}){
  const[tab,setTab]=useState("checkin");
  const[gps,setGps]=useState("idle"); // idle|checking|ok|err|far
  const[gpsAt,setGpsAt]=useState(null);  // timestamp ที่ตรวจสอบพิกัด
  const GPS_TTL = 3 * 60 * 1000;        // หมดอายุใน 3 นาที
  const[gd,setGd]=useState(null);
  const[gMsg,setGMsg]=useState("");
  // ✅ Key fix: local session overrides — never lost on server reload
  const[localCI,setLocalCI]=useState(null);   // ISO string of local check-in this session
  const[localCO,setLocalCO]=useState(null);   // ISO string of local check-out
  const[localBS,setLocalBS]=useState(null);   // break start
  const[localBE,setLocalBE]=useState(null);   // break end
  const[busy,setBusy]=useState(false);
  const[lf,setLf]=useState({type:"sick",start:today(),end:today(),reason:""});
  const[now,setNow]=useState(new Date());
  const[pf,setPf]=useState({});
  const[showEmoji,setShowEmoji]=useState(false);
  const[newPin,setNewPin]=useState("");const[cfPin,setCfPin]=useState("");const[showPin,setShowPin]=useState(false);
  const[retryBanner,setRetryBanner]=useState(null); // null | { count, success }
  useEffect(()=>{
    const t=setInterval(()=>{
      setNow(new Date());
      // ── GPS expiry check ──
      setGpsAt(prev=>{
        if(prev && Date.now()-prev > GPS_TTL){
          setGps("idle");
          setGMsg("⏱ พิกัดหมดอายุ — กรุณาตรวจสอบใหม่");
          return null;
        }
        return prev;
      });
    },1000);
    return()=>clearInterval(t);
  },[]);

  const me = empList.find(e=>e.id===user.id)||user;
  useEffect(()=>{ setPf({email:me.email||"",phone:me.phone||"",note:me.note||"",avatar:me.avatar||"🐾"}); },[me.id]);

  // Sync from server — use ref to track initialization, avoids overwriting optimistic updates
  const syncedFromServer = useRef(false);
  useEffect(()=>{
    syncedFromServer.current = false;
  },[user.id]);

  // ── Auto-retry pending queue ตอนเปิดแอป/กลับมาจาก background ──────────────
  useEffect(()=>{
    const q = pqLoad().filter(i => i.params.empId === user.id);
    if(!q.length) return;
    // มี queue รอ retry → แจ้งเตือน แล้ว flush
    setRetryBanner({ count:q.length, success:null });
    pqFlush((item)=>{
      // sync local state ถ้า retry สำเร็จ
      if(item.action==="checkIn")    setLocalCI(item.params.time);
      if(item.action==="checkOut")   setLocalCO(item.params.time);
      if(item.action==="breakStart") setLocalBS(item.params.time);
      if(item.action==="breakEnd")   setLocalBE(item.params.time);
    }).then(n=>{
      setRetryBanner({ count:q.length, success:n });
      setTimeout(()=>{ setRetryBanner(null); onReloadRec(); }, 4000);
    });
  },[user.id]);

  // ── Visibility change — retry เมื่อกลับมาจาก background ──────────────────
  useEffect(()=>{
    const onVisible = () => {
      if(document.visibilityState !== "visible") return;
      const q = pqLoad().filter(i => i.params.empId === user.id);
      if(!q.length) return;
      pqFlush((item)=>{
        if(item.action==="checkIn")    setLocalCI(item.params.time);
        if(item.action==="checkOut")   setLocalCO(item.params.time);
        if(item.action==="breakStart") setLocalBS(item.params.time);
        if(item.action==="breakEnd")   setLocalBE(item.params.time);
      }).then(n=>{ if(n>0){ showToast(true,`🔄 sync ${n} รายการสำเร็จ`); onReloadRec(); } });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  },[user.id]);

  useEffect(()=>{
    if(syncedFromServer.current) return; // Already initialized this session
    const tr = records[today()]?.[user.id];
    if(!tr) return; // Records not loaded yet — will retry on next update
    // Sync all local state from server (only once per login session)
    syncedFromServer.current = true;
    if(tr.checkIn)    setLocalCI(tr.checkIn);
    if(tr.checkOut)   setLocalCO(tr.checkOut);
    if(tr.breakStart) setLocalBS(tr.breakStart);
    if(tr.breakEnd)   setLocalBE(tr.breakEnd);
  },[records, user.id]);

  const s = getTodaySchedule(me, gSch);
  const todRec = records[today()]?.[user.id];
  // Merge server record with local session state
  const effectiveRec = {
    ...(todRec||{}),
    checkIn:    localCI || todRec?.checkIn    || null,
    checkOut:   localCO || todRec?.checkOut   || null,
    breakStart: localBS || todRec?.breakStart || null,
    breakEnd:   localBE || todRec?.breakEnd   || null,
    leaveType:  todRec?.leaveType  || null,
    leaveStatus:todRec?.leaveStatus|| null,
  };
  const st = STATUS(effectiveRec, s, now);

  // ── 🔔 Push Notification — ลงทะเบียนรับ push จาก server (ทำงานแม้ปิดแอป) ──
  const[notifyOn, setNotifyOn] = useState(()=>getNotifyEnabled());

  const urlBase64ToUint8Array = (base64String) => {
    const padding = "=".repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(base64);
    return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)));
  };

  const subscribeToPush = async () => {
    if(!("serviceWorker" in navigator) || !("PushManager" in window)){
      showToast(false,"เบราว์เซอร์นี้ไม่รองรับ Push Notification"); return false;
    }
    try{
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if(!sub){
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
      }
      const j = sub.toJSON();
      await call("savePushSubscription", {
        empId: user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth,
      });
      return true;
    }catch(e){
      showToast(false,"ลงทะเบียนแจ้งเตือนไม่สำเร็จ: "+String(e));
      return false;
    }
  };

  const requestNotifyPermission = async () => {
    if(typeof Notification==="undefined"){ showToast(false,"เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน"); return; }
    if(Notification.permission!=="granted"){
      const perm = await Notification.requestPermission();
      if(perm!=="granted"){ showToast(false,"กรุณาอนุญาตการแจ้งเตือนในเบราว์เซอร์"); return; }
    }
    const ok = await subscribeToPush();
    if(ok){ setNotifyOn(true); setNotifyEnabled(true); showToast(true,"เปิดการแจ้งเตือนแล้ว 🔔 (ทำงานแม้ปิดแอป)"); }
  };
  const disableNotify = async () => {
    setNotifyOn(false); setNotifyEnabled(false);
    try{
      const reg = await navigator.serviceWorker?.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if(sub){ await call("deletePushSubscription",{endpoint:sub.endpoint}); await sub.unsubscribe(); }
    }catch(_){}
    showToast(true,"ปิดการแจ้งเตือนแล้ว");
  };

  const [testing,setTesting] = useState(false);
  const testPush = async () => {
    if(testing) return;
    setTesting(true);
    try{
      await subscribeToPush(); // ลงทะเบียนเครื่องนี้ใหม่ก่อน กัน subscription หลุด
      const r = await fetch(`${SB_URL}/functions/v1/send-notifications`,{method:"POST",
        headers:{"Content-Type":"application/json",apikey:SB_KEY,Authorization:`Bearer ${SB_KEY}`},
        body:JSON.stringify({test:true,empId:user.id})});
      const j = await r.json();
      if(!j.success) showToast(false,"ทดสอบไม่สำเร็จ: "+(j.error||r.status));
      else if(!j.devices) showToast(false,"ไม่พบเครื่องที่ลงทะเบียน — ลองปิดแล้วเปิดแจ้งเตือนใหม่");
      else{
        const bad=(j.results||[]).filter(x=>!x.ok);
        if(bad.length) showToast(false,`ส่งไม่สำเร็จ ${bad.length}/${j.devices} เครื่อง (${bad[0].status||""} ${bad[0].error||""})`);
        else showToast(true,`ส่งแล้ว ${j.devices} เครื่อง — ลองล็อกหน้าจอแล้วดู 🔒`);
      }
    }catch(e){ showToast(false,"ทดสอบไม่สำเร็จ: "+String(e)); }
    setTesting(false);
  };

  // Auto-subscribe อีกครั้งถ้าเคยเปิดไว้แล้ว (กันกรณี subscription หลุด)
  useEffect(()=>{
    if(notifyOn && Notification?.permission==="granted") subscribeToPush();
  },[]);

  const myRecs = Object.entries(records).flatMap(([d,r])=>r[user.id]?[{date:d,...r[user.id]}]:[]).sort((a,b)=>b.date.localeCompare(a.date));
  const mo=today().slice(0,7), yr=today().slice(0,4);
  const moRecs = myRecs.filter(r=>r.date.startsWith(mo));
  const leaveUsed     = myRecs.filter(r=>r.leaveType&&r.leaveType!=="holiday"&&r.date.startsWith(yr)).length;
  const holidayUsed   = myRecs.filter(r=>r.leaveType==="holiday"&&r.date.startsWith(yr)).length;
  const HOLIDAY_MAX   = 13;
  const holidayLeft   = Math.max(0, HOLIDAY_MAX - holidayUsed);
  const s2 = s || { maxLeaveDays: me?.maxLeaveDays ?? gSch?.maxLeaveDays ?? 10 };
  const leaveLeft  = Math.max(0, s2.maxLeaveDays - leaveUsed);
  const moHrs = moRecs.reduce((x,r)=>x+(dm(r.checkIn,r.checkOut)||0),0); // gross
  // Net hrs (deduct break with ceiling) and OT this month
  const moNet = moRecs.reduce((x,r)=>{ const s3=getScheduleForDate(r.date,me,gSch); const res=calcOT(r.checkIn,r.checkOut,r.breakStart,r.breakEnd,s3); return x+(res?.gross??0); },0); // gross = รวมพักด้วย
  const moOT  = moRecs.reduce((x,r)=>{ const s3=getScheduleForDate(r.date,me,gSch); const res=calcOT(r.checkIn,r.checkOut,r.breakStart,r.breakEnd,s3); return x+(res?.ot??0); },0);
  // Today OT (live)
  const todayOTres = calcOT(effectiveRec.checkIn, effectiveRec.checkOut||new Date().toISOString(), effectiveRec.breakStart, effectiveRec.breakEnd, s);
  const todayNet  = todayOTres?.gross ?? null; // gross รวมพักด้วย
  const todayOT   = todayOTres?.isOT ? todayOTres.ot : 0;

  // ── GPS check ──────────────────────────────────────────────────────────────
  const gpsWatchRef = useRef(null);
  const checkGPS = () => {
    setGps("checking"); setGMsg("");
    if(!navigator.geolocation){ setGps("err"); setGMsg("เบราว์เซอร์ไม่รองรับ GPS"); return; }
    if(gpsWatchRef.current){ navigator.geolocation.clearWatch(gpsWatchRef.current.id); clearTimeout(gpsWatchRef.current.timer); gpsWatchRef.current=null; }
    let best = null, finished = false;
    const finish = () => {
      if(finished) return; finished = true;
      if(gpsWatchRef.current){ navigator.geolocation.clearWatch(gpsWatchRef.current.id); clearTimeout(gpsWatchRef.current.timer); gpsWatchRef.current=null; }
      if(!best){ setGps("err"); setGMsg("ไม่ได้รับสัญญาณ — กรุณาอนุญาต Location"); return; }
      const {latitude:lat,longitude:lng,accuracy:acc} = best;
      if(!location?.lat||!location?.lng){ setGps("ok"); setGpsAt(Date.now()); setGd({lat,lng,acc,dist:0}); setGMsg("✓ รับพิกัดสำเร็จ"); return; }
      const dist = haversine(lat,lng,+location.lat,+location.lng);
      setGd({lat,lng,acc,dist});
      // เข้มตามรัศมีที่ตั้งไว้เป๊ะ ไม่ผ่อนผัน (ตั้งค่า GPS_TOLERANCE_M ได้ถ้าต้องการผ่อน เช่น 10)
      const radius = +location.radius || 200;
      const tol = GPS_TOLERANCE_M > 0 ? Math.min(Math.max(acc||0,0), GPS_TOLERANCE_M) : 0;
      const accTxt = acc ? ` (แม่นยำ ±${Math.round(acc)} ม.)` : "";
      if(dist <= radius + tol){ setGps("ok"); setGpsAt(Date.now()); setGMsg(`✓ อยู่ในพื้นที่ — ห่าง ${Math.round(dist)} ม.${accTxt}`); }
      else { setGps("far"); setGMsg(`✗ นอกพื้นที่ — ห่าง ${Math.round(dist)} ม.${accTxt}`); }
    };
    // เก็บพิกัดต่อเนื่องสูงสุด ~8 วินาที แล้วใช้ค่าที่แม่นที่สุด (ไม่ใช้ค่าเก่าที่ค้างในเครื่อง)
    const id = navigator.geolocation.watchPosition(
      pos => {
        if(!best || pos.coords.accuracy < best.accuracy) best = pos.coords;
        if(best.accuracy <= 12) finish();
      },
      () => { if(best) finish(); else { finished=true; if(gpsWatchRef.current){ navigator.geolocation.clearWatch(gpsWatchRef.current.id); clearTimeout(gpsWatchRef.current.timer); gpsWatchRef.current=null; } setGps("err"); setGMsg("ไม่ได้รับสัญญาณ — กรุณาอนุญาต Location"); } },
      { enableHighAccuracy:true, timeout:14000, maximumAge:0 }
    );
    gpsWatchRef.current = { id, timer: setTimeout(finish, 8000) };
  };

  // ✅ Optimistic update + NO immediate reload (prevents state loss)
  const doIn = async () => {
    if(gps!=="ok"||busy||localCI||effectiveRec.checkIn) return;
    setBusy(true);
    const time = nowISO();
    const params = {date:today(),empId:user.id,time,lat:gd.lat,lng:gd.lng};
    setLocalCI(time); // Optimistic update ทันที
    pqAdd({action:"checkIn", params}); // 💾 เก็บไว้ก่อน — กันหาย ถ้าแอปถูก kill
    const r = await call("checkIn", params);
    if(r.success){
      pqRemove("checkIn", user.id); // ✅ ถึง server แล้ว ลบออกจาก queue
      playSound("checkin"); showToast(true, "เช็คอินสำเร็จ ✓ "+ft(time));
      if(r.alreadyCheckedIn && r.checkIn) setLocalCI(r.checkIn);
      setTimeout(()=>onReloadRec(), 4000);
    } else {
      // ไม่ลบออกจาก queue — จะ retry ตอนเปิดแอปครั้งถัดไป
      showToast(false, (r.message||"เช็คอินไม่สำเร็จ") + " (จะลองใหม่อัตโนมัติ)");
      // ไม่ rollback localCI เพราะอาจเป็นแค่เน็ตช้าชั่วคราว
    }
    setBusy(false);
  };

  const doOut = async () => {
    if(gps!=="ok"||busy||localCO||effectiveRec.checkOut) return;
    if(!effectiveRec.checkIn){ showToast(false,"กรุณาเช็คอินก่อน"); return; }
    const _ct = new Date().toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Bangkok"});
    const _msg = "ยืนยันเช็คเอาท์ออกงาน?" + "\n\n" + "⏰ เวลาปัจจุบัน: " + _ct + (onBreak ? "\n\n⚠️ กำลังพักอยู่! กด กลับมาแล้ว ก่อนดีกว่า" : "");
    const confirmed = window.confirm(_msg);
    if(!confirmed) return;
    setBusy(true);
    const time = nowISO();
    const params = {date:today(),empId:user.id,time,lat:gd.lat,lng:gd.lng};
    setLocalCO(time);
    pqAdd({action:"checkOut", params}); // 💾 เก็บไว้ก่อน
    const r = await call("checkOut", params);
    if(r.success){
      pqRemove("checkOut", user.id);
      playSound("checkout"); showToast(true, "เช็คเอาท์สำเร็จ ✓ "+ft(time));
      if(r.alreadyCheckedOut && r.checkOut) setLocalCO(r.checkOut);
      setTimeout(()=>onReloadRec(), 4000);
    } else {
      showToast(false, (r.message||"เช็คเอาท์ไม่สำเร็จ") + " (จะลองใหม่อัตโนมัติ)");
    }
    setBusy(false);
  };

  const doBreakStart = async () => {
    // Double-check with server record to prevent multiple breaks
    const serverRec = records[today()]?.[user.id];
    if(gps!=="ok"||busy) return;
    if(serverRec?.breakStart || effectiveRec.breakStart) { 
      // Already has break — sync and show proper state
      if(serverRec?.breakStart) setLocalBS(serverRec.breakStart);
      if(serverRec?.breakEnd)   setLocalBE(serverRec.breakEnd);
      showToast(false,"เริ่มพักแล้ว — ใช้ปุ่ม 'กลับมาแล้ว'"); return;
    }
    if(!effectiveRec.checkIn||effectiveRec.checkOut) return;
    setBusy(true);
    const time = nowISO();
    const params = {date:today(),empId:user.id,time,lat:gd.lat,lng:gd.lng};
    setLocalBS(time);
    pqAdd({action:"breakStart", params}); // 💾
    const r = await call("breakStart", params);
    if(r.success){
      pqRemove("breakStart", user.id);
      if(r.alreadyStarted && r.breakStart) setLocalBS(r.breakStart);
      playSound("breakstart"); showToast(true,"เริ่มพักแล้ว ☕ "+ft(time));
      setTimeout(()=>onReloadRec(),4000);
    } else { showToast(false,(r.message||"ผิดพลาด")+" (จะลองใหม่อัตโนมัติ)"); }
    setBusy(false);
  };
  const doBreakEnd = async () => {
    const serverRec2 = records[today()]?.[user.id];
    if(gps!=="ok"||busy) return;
    if(serverRec2?.breakEnd || effectiveRec.breakEnd) {
      if(serverRec2?.breakEnd) setLocalBE(serverRec2.breakEnd);
      showToast(false,"กลับจากพักแล้ว"); return;
    }
    // Ensure we have breakStart (from server or local)
    const bs = localBS || serverRec2?.breakStart;
    if(!bs) { showToast(false,"กรุณากดเริ่มพักก่อน"); return; }
    if(!localBS && bs) setLocalBS(bs); // sync if missing
    setBusy(true);
    const time = nowISO();
    const params = {date:today(),empId:user.id,time,lat:gd.lat,lng:gd.lng};
    setLocalBE(time);
    pqAdd({action:"breakEnd", params}); // 💾
    const r = await call("breakEnd", params);
    if(r.success){
      pqRemove("breakEnd", user.id);
      if(r.alreadyEnded && r.breakEnd) setLocalBE(r.breakEnd);
      playSound("breakend"); showToast(true,"กลับมาแล้ว ✓ "+ft(time));
      setTimeout(()=>onReloadRec(),4000);
    } else { showToast(false,(r.message||"ผิดพลาด")+" (จะลองใหม่อัตโนมัติ)"); }
    setBusy(false);
  };
  const doLeave = async () => {
    if(!lf.reason.trim()){ showToast(false,"กรุณาระบุเหตุผล"); return; }
    if(lf.type==="holiday" && holidayLeft<=0){ showToast(false,`ใช้วันลานักขัตฤกษ์ครบ ${HOLIDAY_MAX} วันแล้ว`); return; }
    if(lf.type!=="holiday" && leaveLeft<=0){ showToast(false,"วันลาไม่เพียงพอ"); return; }
    setBusy(true);
    const r=await call("submitLeave",{empId:user.id,startDate:lf.start,endDate:lf.end,leaveType:lf.type,reason:lf.reason});
    r.success?(await onReloadRec(),showToast(true,`ส่งคำขอลาสำเร็จ (${r.days} วัน) — รออนุมัติ`)):showToast(false,r.message);
    setBusy(false);
  };

  const saveProfile=async()=>{ setBusy(true);const r=await call("updateEmployee",{id:user.id,...pf});r.success?(await onReloadEmp(),showToast(true,"บันทึกโปรไฟล์สำเร็จ")):showToast(false,r.message);setBusy(false); };
  const changePIN=async()=>{
    if(newPin.length<4){ showToast(false,"PIN ต้องมีอย่างน้อย 4 ตัว"); return; }
    if(newPin!==cfPin){ showToast(false,"PIN ทั้งสองไม่ตรงกัน"); return; }
    setBusy(true);
    const r=await call("updateEmployee",{id:user.id,pin:newPin});
    r.success?(await onReloadEmp(),showToast(true,"เปลี่ยน PIN สำเร็จ"),setNewPin(""),setCfPin(""),setShowPin(false)):showToast(false,r.message);
    setBusy(false);
  };
  const exportCSV=()=>{
    const rows=[["วันที่","เข้างาน","ออกงาน","เริ่มพัก","กลับจากพัก","พัก(น.)","สถานะพัก","ชม.ปกติ(ตาราง)","ชม.รวม(รวมพัก)","OT(น.)","OT(ชม:น.)","สถานะงาน","ประเภทลา"]];
    myRecs.forEach(r=>{ const s3=getScheduleForDate(r.date,me,gSch);const st3=STATUS(r,s3);const bm=dm(r.breakStart,r.breakEnd);const total=dm(r.checkIn,r.checkOut);const net=total!=null?total-(bm||0):null;const bs=breakStatus(bm,s3?.breakLimitMins); const otRes3=calcOT(r.checkIn,r.checkOut,r.breakStart,r.breakEnd,s3); rows.push([r.date,ft(r.checkIn),ft(r.checkOut),ft(r.breakStart),ft(r.breakEnd),bm!=null?bm:"",bs?bs.l:"",otRes3?hm(otRes3.normal):"",otRes3?hm(otRes3.gross):"",otRes3?.ot||"",otRes3?.isOT?hm(otRes3.ot):"",st3.l]); });
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\uFEFF"+rows.map(x=>x.join(",")).join("\n")],{type:"text/csv;charset=utf-8;"}));a.download=`att_${user.id}_${today()}.csv`;a.click();
  };

  const gCol={idle:"var(--tx3)",checking:"var(--yellow)",ok:"var(--acc)",err:"var(--red)",far:"var(--red)"}[gps];
  const hasCI    = !!(localCI || effectiveRec.checkIn);
  const hasCO    = !!(localCO || effectiveRec.checkOut);
  const svrRec   = records[today()]?.[user.id];  // server record for today
  const hasBS    = !!(localBS || effectiveRec.breakStart || svrRec?.breakStart);
  const hasBE    = !!(localBE || effectiveRec.breakEnd   || svrRec?.breakEnd);
  const canIn    = gps==="ok" && !hasCI && !busy; // อนุญาตเช็คอินแม้มีใบลา (override ได้)
  const onBreak  = hasBS && !hasBE;   // กำลังพักอยู่จริงๆ
  const canOut   = gps==="ok" && hasCI && !hasCO && hasBE && !onBreak && !busy; // ออกได้หลังกลับจากพักแล้วเท่านั้น
  const canBreakStart = gps==="ok" && hasCI && !hasCO && !hasBS && !busy;
  const canBreakEnd   = gps==="ok" && onBreak && !busy;
  const breakMins = dm(localBS||effectiveRec.breakStart, localBE||effectiveRec.breakEnd);
  const workMinsNet = (()=>{ const total=dm(effectiveRec.checkIn,effectiveRec.checkOut); if(!total) return null; return total-(breakMins||0); })();
  const wsArr    = s ? Object.entries(typeof me.weekSchedule==="object"?me.weekSchedule||{}:{}) : [];

  return(
    <div style={{maxWidth:500,margin:"0 auto",padding:"12px 12px 110px"}}>
      {showEmoji&&<EmojiPicker value={pf.avatar} onChange={av=>setPf({...pf,avatar:av})} onClose={()=>setShowEmoji(false)}/>}

      {/* Hero */}
      <div style={{background:"var(--hdrBg)",color:"var(--hdrTx)",borderRadius:28,padding:tab==="checkin"?"18px 18px 76px":"18px 18px 20px",marginBottom:tab==="checkin"?0:14,display:"flex",flexDirection:"column",gap:16,position:"relative",overflow:"hidden"}}>
        {xmasInfo().on&&<Snowfall count={18}/>}
        <div style={{display:"flex",alignItems:"center",gap:12}}>
          <div style={{width:44,height:44,background:"var(--accBg)",border:"1.5px solid var(--acc)",borderRadius:14,display:"flex",alignItems:"center",justifyContent:"center",overflow:"hidden",flexShrink:0}}><AvatarImg src={me.avatar} size={44} name={me.name}/></div>
          <div style={{flexGrow:1,minWidth:0}}>
            <div style={{fontSize:13,color:"var(--hdrTx2)"}}>{(()=>{const h=new Date(now.toLocaleString("en-US",{timeZone:"Asia/Bangkok"})).getHours();return h<12?"สวัสดีตอนเช้า":h<17?"สวัสดีตอนบ่าย":"สวัสดีตอนเย็น";})()}</div>
            <div style={{fontSize:18,fontWeight:600,color:"var(--hdrTx)",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{me.name}</div>
          </div>
          <button onClick={onLogout} aria-label="ออกจากระบบ" style={{background:"var(--hdrBtn)",color:"var(--hdrTx)",border:"none",padding:"0 16px",fontSize:14,fontWeight:600,borderRadius:14,minHeight:44,flexShrink:0}}>ออก</button>
        </div>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,fontSize:13,color:"var(--hdrTx2)"}}>
          <span>{BRAND_FULL}</span>
          <span>{now.toLocaleDateString("th-TH",{weekday:"long",day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Bangkok"})}</span>
        </div>
      </div>

      {/* Status card (overlaps hero) */}
      {tab==="checkin"&&(
        <div className="card" style={{margin:"-56px 6px 14px",padding:"20px 20px 18px",boxShadow:"var(--shadow2)",display:"flex",flexDirection:"column",gap:14,position:"relative"}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",minHeight:30}}>
            <span style={{fontSize:13,color:"var(--tx2)",fontWeight:500}}>สถานะปัจจุบัน</span>
            {!st.isOff&&<span className="pill" style={{background:st.bg==="transparent"?"var(--card2)":st.bg,color:st.c,gap:8,padding:"6px 12px",fontSize:13}}>
              <span style={{width:8,height:8,borderRadius:"50%",background:st.c,display:"inline-block"}}/>
              {st.l}
            </span>}
          </div>
          <div style={{display:"flex",alignItems:"baseline",gap:8}}>
            <span style={{fontSize:48,lineHeight:1,fontWeight:700,letterSpacing:-1,fontVariantNumeric:"tabular-nums"}}>{now.toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Bangkok"})}<span style={{fontSize:30,fontWeight:600,color:"var(--acc)",letterSpacing:0}}>:{now.toLocaleTimeString("th-TH",{second:"2-digit",timeZone:"Asia/Bangkok"}).padStart(2,"0")}</span></span>
            <span style={{fontSize:15,color:"var(--tx2)"}}>น.</span>
          </div>
          {/* GPS chip */}
          <div style={{display:"flex",alignItems:"center",gap:8,padding:"8px 8px 8px 12px",borderRadius:14,fontSize:13,fontWeight:500,background:gps==="ok"?"var(--accBg)":(gps==="far"||gps==="err")?"var(--redBg)":"var(--card2)",color:gps==="ok"?"var(--acc)":(gps==="far"||gps==="err")?"var(--red)":gps==="checking"?"var(--yellow)":"var(--tx2)"}}>
            <svg className={gps==="checking"?"spin":""} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{flexShrink:0}}><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>
            <span style={{flexGrow:1,minWidth:0}}>
              {gps==="idle"?"ยังไม่ได้ตรวจสอบพิกัด":gps==="checking"?"กำลังรับสัญญาณ GPS...":gMsg}
              {gps==="ok"&&gpsAt&&(()=>{
                const remaining = Math.max(0, Math.ceil((GPS_TTL-(Date.now()-gpsAt))/1000));
                return <span style={{fontSize:11,opacity:.75,marginLeft:8,fontVariantNumeric:"tabular-nums"}}>⏱ {Math.floor(remaining/60)}:{String(remaining%60).padStart(2,"0")}</span>;
              })()}
            </span>
            <button onClick={checkGPS} disabled={gps==="checking"} style={gps==="ok"
              ?{flexShrink:0,background:"var(--card)",color:"var(--acc)",border:"1px solid var(--acc)",padding:"0 12px",minHeight:36,fontSize:12,fontWeight:700,borderRadius:10}
              :{flexShrink:0,background:"linear-gradient(135deg,#12A39B,#0B6B63)",color:"#fff",border:"none",padding:"0 16px",minHeight:38,fontSize:13,fontWeight:700,borderRadius:11,boxShadow:"0 6px 14px rgba(11,122,117,.38), inset 0 1px 0 rgba(255,255,255,.3)",opacity:gps==="checking"?.7:1}}>{gps==="ok"?"ตรวจใหม่":"ตรวจสอบพิกัด"}</button>
          </div>
          {/* Break / leave badges */}
          {((hasBS&&!hasBE)||hasBE||todRec?.leaveStatus)&&<div style={{display:"flex",flexWrap:"wrap",gap:6}}>
            {hasBS&&!hasBE&&(()=>{
              const bsTime = localBS||effectiveRec.breakStart||svrRec?.breakStart;
              const liveMins=dm(bsTime,now.toISOString());
              const limit=s?.breakLimitMins??60;
              const over=liveMins!=null&&liveMins>limit;
              const deductLabel = !over ? ` (หัก ${limit}น.)` : ` (⚠ เกิน ${liveMins-limit}น.)`;
              return <span className="pill" style={{background:over?"var(--redBg)":"var(--yellowBg)",color:over?"var(--red)":"var(--yellow)",border:`1px solid ${over?"var(--red)":"var(--yellow)"}40`,animation:"pulse 2s infinite"}}>
                {over?"🔴":"☕"} พักอยู่ {liveMins!=null?hm(liveMins):"..."}{deductLabel}
              </span>;
            })()}
            {hasBE&&(()=>{
              const bm2=dm(effectiveRec.breakStart,effectiveRec.breakEnd);
              const limit2=s?.breakLimitMins??60;
              const bs2=breakStatus(bm2,limit2);
              const deductLabel = bm2!=null&&bm2<limit2?` (หักเต็ม ${limit2}น.)` : "";
              return bs2?<span className="pill" style={{background:bs2.bg,color:bs2.c}}>☕ {bs2.l}{deductLabel}</span>:null;
            })()}
            {todRec?.leaveStatus&&<span className="pill" style={{background:{pending:"var(--yellowBg)",approved:"var(--accBg)",rejected:"var(--redBg)"}[todRec.leaveStatus],color:{pending:"var(--yellow)",approved:"var(--acc)",rejected:"var(--red)"}[todRec.leaveStatus]}}>{todRec.leaveStatus==="pending"?"⏳ รออนุมัติ":todRec.leaveStatus==="approved"?"✓ อนุมัติ":"✗ ไม่อนุมัติ"}</span>}
          </div>}
          {!s&&<div style={{fontSize:12,color:"var(--tx2)"}}>วันหยุด — ไม่มีตารางงานวันนี้</div>}
        </div>
      )}

      {/* Bottom navigation */}
      <nav aria-label="เมนูหลัก" style={{position:"fixed",left:0,right:0,bottom:0,zIndex:300,display:"flex",justifyContent:"center",pointerEvents:"none"}}>
        <div style={{width:"100%",maxWidth:500,display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",padding:"8px 8px 14px",background:"var(--card)",borderRadius:"24px 24px 0 0",boxShadow:"0 -6px 20px rgba(15,42,67,.10)",pointerEvents:"auto"}}>
          {[["checkin","หน้าหลัก"],["leave","ลา"],["history","ประวัติ"],["schedule","ปฏิทิน"],["profile","โปรไฟล์"]].map(([k,lb])=>{
            const on = tab===k || (k==="leave"&&tab==="calendar");
            return(
              <button key={k} onClick={()=>setTab(k)} aria-current={on?"page":undefined} style={{background:"none",border:"none",display:"flex",flexDirection:"column",alignItems:"center",gap:4,padding:"6px 0",minHeight:48,color:on?"var(--acc)":"var(--tx2)",fontSize:12,fontWeight:on?600:500,borderRadius:12,transform:"none"}}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={on?2:1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{NAV_PATHS[k]}</svg>{lb}
              </button>
            );
          })}
        </div>
      </nav>

      {/* CHECKIN TAB */}
      {tab==="checkin"&&(
        <div className="fade">
          {/* 🔄 Retry banner — แสดงเมื่อมี pending action ที่ยังไม่ถึง server */}
          {retryBanner && (
            <div style={{
              padding:"11px 16px",marginBottom:10,borderRadius:12,display:"flex",alignItems:"center",gap:10,
              background: retryBanner.success===null ? "var(--yellowBg)" : retryBanner.success>0 ? "var(--accBg)" : "var(--redBg)",
              border: `1px solid ${retryBanner.success===null ? "var(--yellow)" : retryBanner.success>0 ? "var(--acc)" : "var(--red)"}`,
              animation:"fd .3s ease"
            }}>
              <span style={{fontSize:20,animation:retryBanner.success===null?"spin .8s linear infinite":""}}>{retryBanner.success===null?"🔄":retryBanner.success>0?"✅":"⚠"}</span>
              <div>
                <div style={{fontSize:13,fontWeight:700,color:retryBanner.success===null?"var(--yellow)":retryBanner.success>0?"var(--acc)":"var(--red)"}}>
                  {retryBanner.success===null ? `กำลัง sync ${retryBanner.count} รายการที่ค้างอยู่...` : retryBanner.success>0 ? `✓ sync ${retryBanner.success} รายการสำเร็จแล้ว` : "sync ไม่สำเร็จ — จะลองอีกครั้งเมื่อเปิดแอป"}
                </div>
                <div style={{fontSize:11,color:"var(--tx2)"}}>
                  {retryBanner.success===null ? "พบข้อมูลที่ยังไม่ถึง server จากครั้งที่แล้ว" : retryBanner.success>0 ? "ข้อมูลเช็คอิน/เช็คเอาท์ถูกบันทึกเรียบร้อยแล้ว" : "กรุณาตรวจสอบสัญญาณอินเทอร์เน็ต"}
                </div>
              </div>
            </div>
          )}
          {/* 🔔 Notify suggestion banner — แสดงถ้ายังไม่เคยตั้งค่า และเบราว์เซอร์รองรับ */}
          {!notifyOn && typeof Notification!=="undefined" && Notification.permission!=="denied" && (
            <div style={{padding:"11px 16px",marginBottom:10,borderRadius:12,display:"flex",alignItems:"center",gap:10,background:"var(--accBg)",border:"1px solid var(--acc)40"}}>
              <span style={{fontSize:20}}>🔔</span>
              <div style={{flex:1}}>
                <div style={{fontSize:13,fontWeight:700,color:"var(--acc)"}}>เปิดแจ้งเตือนเวลาเข้า-ออกงาน?</div>
                <div style={{fontSize:11,color:"var(--tx2)"}}>เตือนอัตโนมัติตามกะของคุณ ไม่พลาดเช็คอิน/เอาท์</div>
              </div>
              <button onClick={requestNotifyPermission} style={{background:"var(--acc)",color:"#fff",border:"none",padding:"7px 14px",fontSize:12,fontWeight:700,borderRadius:9,flexShrink:0}}>เปิดเลย</button>
            </div>
          )}
          {/* Action buttons 2x2 — handlers / can-rules unchanged */}
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12}}>
            {[
              {k:"in",  lb:"เช็คอิน",  sub:"Check in",  can:canIn,         done:hasCI, time:localCI||effectiveRec.checkIn,                                 col:"var(--acc)",    fill:"#0B7A75", glow:"rgba(11,122,117,.35)", fn:doIn,         ic:IC_IN},
              {k:"bs",  lb:hasBS?"พักอยู่":"เริ่มพัก",     sub:"Start break", can:canBreakStart, done:hasBS, time:localBS||effectiveRec.breakStart||svrRec?.breakStart, col:"var(--yellow)", fill:"#B45309", glow:"rgba(180,83,9,.32)",   fn:doBreakStart, ic:IC_BREAK},
              {k:"be",  lb:hasBE?"กลับแล้ว":"กลับมาแล้ว", sub:"End break",   can:canBreakEnd,   done:hasBE, time:localBE||effectiveRec.breakEnd||svrRec?.breakEnd,     col:"var(--acc2)",   fill:"#1D4ED8", glow:"rgba(29,78,216,.32)",  fn:doBreakEnd,   ic:IC_PLAY},
              {k:"out", lb:"เช็คเอาท์", sub:onBreak?"กำลังพักอยู่":(hasCI&&!hasCO&&!hasBE)?"ออกได้หลังกลับจากพัก":"Check out", can:canOut, done:hasCO, time:localCO||effectiveRec.checkOut,                   col:"var(--red)",    fill:"#B42318", glow:"rgba(180,35,24,.30)",  fn:doOut,        ic:IC_OUT},
            ].map(b=>{
              const on = b.can;
              const look = on
                ? {background:b.fill,color:"#fff",border:"none",boxShadow:`0 10px 20px ${b.glow}`}
                : {background:"#E4E9EF",color:"#55657A",border:"none",boxShadow:"none",cursor:"not-allowed"};
              return(
                <button key={b.k} onClick={b.fn} disabled={!on} style={{borderRadius:20,padding:"14px 16px",minHeight:100,display:"flex",flexDirection:"column",alignItems:"flex-start",justifyContent:"space-between",textAlign:"left",transition:"all .2s",opacity:1,...look}}>
                  <span style={{display:"flex",width:34,height:34,borderRadius:11,alignItems:"center",justifyContent:"center",background:on?"rgba(255,255,255,.22)":"rgba(85,101,122,.14)"}}>{b.ic}</span>
                  <span style={{display:"block"}}>
                    <span style={{display:"block",fontSize:17,fontWeight:700}}>{b.lb}</span>
                    <span style={{display:"block",fontSize:12,opacity:.85}}>{b.done&&b.time?<span className="mono">{ft(b.time)}</span>:b.sub}</span>
                    {busy&&on&&<span style={{display:"block",fontSize:10,opacity:.8}}>⏳ กำลังบันทึก...</span>}
                  </span>
                </button>
              );
            })}
          </div>

          {!s&&<div style={{background:"var(--yellowBg)",border:"1px solid var(--yellow)50",borderRadius:10,padding:"10px 14px",marginBottom:10,fontSize:12,color:"var(--yellow)",textAlign:"center"}}>📅 วันนี้ไม่มีตารางงาน — ตรวจสอบกับ Admin</div>}
          {/* Today's log */}
          <div className="card" style={{padding:"16px 18px",marginBottom:12,display:"flex",flexDirection:"column",gap:12}}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between"}}>
              <span style={{fontSize:15,fontWeight:600}}>บันทึกวันนี้</span>
              <span style={{fontSize:12,color:"var(--tx2)"}}>{s?`กะ ${s.startTime}–${s.endTime}`:"วันหยุด"}</span>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:8}}>
              {[["เข้างาน",hasCI,localCI||effectiveRec.checkIn],["เริ่มพัก",hasBS,localBS||effectiveRec.breakStart||svrRec?.breakStart],["เลิกพัก",hasBE,localBE||effectiveRec.breakEnd||svrRec?.breakEnd],["ออกงาน",hasCO,localCO||effectiveRec.checkOut]].map(([lb,has,t])=>(
                <div key={lb} style={{background:"var(--card2)",borderRadius:12,padding:"10px 8px",textAlign:"center"}}>
                  <div style={{fontSize:11,color:"var(--tx2)"}}>{lb}</div>
                  <div style={{fontSize:15,fontWeight:600,fontVariantNumeric:"tabular-nums",marginTop:2}}>{has?ft(t):"--:--"}</div>
                </div>
              ))}
            </div>
            {s&&<div style={{fontSize:11,color:"var(--tx2)",display:"flex",flexWrap:"wrap",gap:"4px 12px"}}>
              <span>⏱ ผ่อนผัน {s.graceMins} น.</span>
              <span>☕ พัก {s.breakLimitMins??60} น./วัน (นับเต็ม)</span>
              {location?.name&&<span>📍 {location.name}</span>}
            </div>}
          </div>

          <button onClick={()=>setTab("leave")} style={{width:"100%",padding:11,background:"var(--purpleBg)",color:"var(--purple)",border:"1px solid var(--purple)40",fontSize:13,fontWeight:600,borderRadius:12,marginTop:6}}>
            🌿 ส่งคำขอลา — เหลือ {leaveLeft} วัน · 🎌 นักขัต {holidayLeft} วัน
          </button>

          {/* 👥 ใครพักอยู่บ้าง — แสดงให้ทุกคนเห็น */}
          {(()=>{
            const todayRecs2 = records[today()]||{};
            const onBreakNow = empList.filter(e=>{
              const r2 = todayRecs2[e.id];
              return r2?.breakStart && !r2?.breakEnd && !r2?.checkOut;
            });
            if(onBreakNow.length===0) return null;
            return(
              <div className="card2" style={{padding:"11px 14px",marginTop:10,borderColor:"var(--yellow)50",background:"var(--yellowBg)"}}>
                <div style={{fontSize:11,fontWeight:700,color:"var(--yellow)",marginBottom:8,display:"flex",alignItems:"center",gap:6}}>
                  <span style={{animation:"pulse 2s infinite"}}>☕</span> กำลังพักอยู่ {onBreakNow.length} คน
                </div>
                <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                  {onBreakNow.map(e=>{
                    const r2=todayRecs2[e.id];
                    const mins=dm(r2?.breakStart, new Date().toISOString());
                    const limit=getTodaySchedule(e,gSch)?.breakLimitMins??60;
                    const over=mins!=null&&mins>limit;
                    return(
                      <div key={e.id} className="card" style={{padding:"7px 12px",display:"flex",alignItems:"center",gap:8,borderColor:over?"var(--red)40":"var(--yellow)40"}}>
                        <span style={{fontSize:20}}><AvT v={e.avatar} name={e.name}/></span>
                        <div>
                          <div style={{fontSize:12,fontWeight:600,color:over?"var(--red)":"var(--tx)"}}>{e.name}</div>
                          <div className="mono" style={{fontSize:11,color:over?"var(--red)":"var(--yellow)"}}>
                            {mins!=null?hm(mins):"..."}{over?" ⚠ เกิน "+(mins-limit)+"น.":""}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
          <div style={{fontSize:13,fontWeight:600,margin:"18px 4px 8px"}}>สรุปเดือนนี้</div>
      {/* Stats */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:8,marginBottom:8}}>
        <Stat label="เข้างาน/เดือน" value={moRecs.filter(r=>r.checkIn&&!r.leaveType).length} color="var(--acc)"/>
        <Stat label="มาสาย" value={moRecs.filter(r=>{const s3=getScheduleForDate(r.date,me,gSch);return STATUS(r,s3).l.startsWith("มาสาย");}).length} color="var(--yellow)"/>
        <Stat label="ลาแล้ว" value={leaveUsed} color="var(--purple)"/>
        <Stat label="วันลาคงเหลือ" value={leaveLeft} color="var(--acc2)"/>
        <Stat label="🎌นักขัตฤกษ์คงเหลือ" value={`${holidayLeft}/${HOLIDAY_MAX}`} color="var(--orange)"/>
      </div>
      {/* Hours summary row */}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:7,marginBottom:12}}>
        <div className="card2" style={{padding:"10px 10px",textAlign:"center"}}>
          <div style={{fontSize:10,color:"var(--tx2)",marginBottom:4}}>⏱ ชม.รวม/เดือน</div>
          <div className="mono" style={{fontSize:18,fontWeight:700,color:"var(--acc)"}}>{hm(moNet)}</div>
        </div>
        <div className="card2" style={{padding:"10px 10px",textAlign:"center",borderColor:moOT>0?"var(--orange)40":"var(--br2)",background:moOT>0?"var(--orangeBg)":"var(--card2)"}}>
          <div style={{fontSize:10,color:moOT>0?"var(--orange)":"var(--tx2)",marginBottom:4}}>🔥 OT เดือนนี้</div>
          <div className="mono" style={{fontSize:18,fontWeight:700,color:moOT>0?"var(--orange)":"var(--tx3)"}}>{moOT>0?hm(moOT):"—"}</div>
        </div>
        <div className="card2" style={{padding:"10px 10px",textAlign:"center",borderColor:todayOT>0?"var(--orange)40":"var(--br2)",background:todayOT>0?"var(--orangeBg)":"var(--card2)"}}>
          <div style={{fontSize:10,color:todayOT>0?"var(--orange)":"var(--tx2)",marginBottom:4}}>{todayOT>0?"🔥 OT วันนี้":"⏱ ทำงานวันนี้"}</div>
          <div className="mono" style={{fontSize:18,fontWeight:700,color:todayOT>0?"var(--orange)":"var(--acc2)"}}>{todayOT>0?hm(todayOT):todayNet!=null?hm(todayNet):"—"}</div>
        </div>
      </div>

        </div>
      )}

      {/* HISTORY TAB */}
      {tab==="history"&&(
        <div className="fade">
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
            <span style={{fontSize:12,color:"var(--tx2)"}}>{myRecs.length} รายการ · เดือนนี้ {hm(moHrs)}</span>
            <button onClick={exportCSV} style={{background:"var(--accBg)",color:"var(--acc)",border:"1px solid var(--acc)50",padding:"7px 14px",fontSize:12,fontWeight:700}}>⬇ CSV</button>
          </div>
          {myRecs.length===0?<div className="card2" style={{padding:50,textAlign:"center",color:"var(--tx3)",fontSize:14}}>📋 ยังไม่มีประวัติ</div>
          :<div className="card" style={{overflow:"hidden"}}>
            <table>
              <thead><tr><th>วันที่</th><th>เข้า</th><th>ออก</th><th>พัก</th><th>รวม</th><th>OT/สถานะ</th></tr></thead>
              <tbody>{myRecs.map(r=>{ const s3=getScheduleForDate(r.date,me,gSch);const st2=STATUS(r,s3);const bm=dm(r.breakStart,r.breakEnd);const otRes=calcOT(r.checkIn,r.checkOut,r.breakStart,r.breakEnd,s3);const bs=breakStatus(bm,s3?.breakLimitMins); return(
                <tr key={r.date}>
                  <td style={{fontSize:11,color:"var(--tx2)"}}>{fd(r.date)}</td>
                  <td className="mono" style={{color:"var(--acc)",fontSize:12}}>{ft(r.checkIn)}</td>
                  <td className="mono" style={{color:r.checkOut?"var(--red)":"var(--tx3)",fontSize:12}}>{ft(r.checkOut)}</td>
                  <td style={{fontSize:11}}>
                    {bs?<span className="pill" style={{background:bs.bg,color:bs.c,fontSize:9}}>☕ {bs.l}</span>:<span style={{color:"var(--tx3)"}}>—</span>}
                  </td>
                  <td className="mono" style={{color:"var(--acc2)",fontSize:12}}>{otRes?hm(otRes.gross):"—"}</td>
                  <td>
                    {otRes?.isOT
                      ?<span className="pill" style={{background:"var(--orangeBg)",color:"var(--orange)",fontSize:9}}>🔥 OT {hm(otRes.ot)}</span>
                      :<span className="pill" style={{background:st2.bg,color:st2.c,fontSize:9}}>{st2.l}</span>
                    }
                  </td>
                </tr>
              );})}</tbody>
            </table>
          </div>}
        </div>
      )}

      {/* LEAVE TAB */}
      {tab==="leave"&&(
        <div className="fade">
          <button onClick={()=>setTab("calendar")} style={{width:"100%",minHeight:48,marginBottom:12,background:"var(--card)",color:"var(--acc)",border:"1px solid var(--br2)",borderRadius:16,fontSize:14,fontWeight:600,boxShadow:"var(--shadow)"}}>📅 ดูปฏิทิน ใครลาวันไหน</button>
          <div className="card" style={{padding:20,marginBottom:14}}>
            <div className="sec">ส่งคำขอลา</div>
            <div style={{display:"grid",gap:12}}>
              <div><label className="lbl">ประเภท</label>
                <select value={lf.type} onChange={e=>setLf({...lf,type:e.target.value})}>
                  <option value="sick">🤒 ลาป่วย</option>
                  <option value="personal">📝 ลากิจ</option>
                  <option value="vacation">🌴 ลาพักร้อน</option>
                  <option value="holiday">🎌 ลานักขัตฤกษ์</option>
                </select>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <div><label className="lbl">วันเริ่มลา</label><input type="date" value={lf.start} onChange={e=>setLf({...lf,start:e.target.value})}/></div>
                <div><label className="lbl">วันสุดท้าย</label><input type="date" value={lf.end} onChange={e=>setLf({...lf,end:e.target.value})}/></div>
              </div>
              <div><label className="lbl">เหตุผล</label><textarea rows={3} value={lf.reason} onChange={e=>setLf({...lf,reason:e.target.value})} placeholder="ระบุเหตุผล..." style={{resize:"vertical"}}/></div>
            </div>
            <button onClick={doLeave} disabled={busy} style={{marginTop:14,width:"100%",padding:12,background:"linear-gradient(135deg,#5b21b6,#7c3aed)",color:"#fff",fontWeight:700,borderRadius:12}}>{busy?"กำลังส่ง...":"ส่งคำขอลา →"}</button>
          </div>
          <div style={{fontSize:12,color:"var(--tx2)",marginBottom:10,paddingLeft:4,display:"flex",gap:14,flexWrap:"wrap"}}>
            <span>📋 ใช้ลา {leaveUsed}/{s2.maxLeaveDays} วัน ปีนี้</span>
            <span>🎌 นักขัตฤกษ์ {holidayUsed}/{HOLIDAY_MAX} วัน ปีนี้</span>
          </div>
          <div className="card" style={{overflow:"hidden"}}>
            {myRecs.filter(r=>r.leaveType).length===0?<div style={{padding:30,textAlign:"center",color:"var(--tx3)",fontSize:13}}>🌿 ยังไม่มีประวัติการลา</div>
            :<table>
              <thead><tr><th>วันที่</th><th>ประเภท</th><th>สถานะ</th><th>เหตุผล</th></tr></thead>
              <tbody>{myRecs.filter(r=>r.leaveType).map(r=>{ const ls=r.leaveStatus||"pending"; return(
                <tr key={r.date}>
                  <td style={{fontSize:11}}>{fd(r.date)}</td>
                  <td><span className="pill" style={{background:"var(--purpleBg)",color:"var(--purple)",fontSize:9}}>{{sick:"🤒 ลาป่วย",personal:"📝 ลากิจ",vacation:"🌴 พักร้อน",holiday:"🎌 นักขัตฤกษ์"}[r.leaveType]||r.leaveType}</span></td>
                  <td>
                    <span className="pill" style={{background:{pending:"var(--yellowBg)",approved:"var(--accBg)",rejected:"var(--redBg)"}[ls],color:{pending:"var(--yellow)",approved:"var(--acc)",rejected:"var(--red)"}[ls],fontSize:9}}>{ls==="pending"?"⏳รออนุมัติ":ls==="approved"?"✓อนุมัติ":"✗ปฏิเสธ"}</span>

                  </td>
                  <td style={{color:"var(--tx2)",fontSize:12}}>{r.leaveReason||"—"}</td>
                </tr>
              );})}</tbody>
            </table>}
          </div>
        </div>
      )}

      {/* HOLIDAY CALENDAR TAB — ใครลาวันไหน */}
      {tab==="calendar"&&(
        <div className="fade">
          <button onClick={()=>setTab("leave")} style={{minHeight:44,marginBottom:10,background:"none",color:"var(--acc)",fontSize:14,fontWeight:600,padding:"0 4px"}}>← กลับไปใบลา</button>
          <HolidayCalendar records={records} employees={empList} gSch={gSch}/>
        </div>
      )}

      {/* MY CALENDAR TAB — ปฏิทินกะงาน/การเข้างานของฉัน */}
      {tab==="schedule"&&<MyCalendar me={me} records={records} gSch={gSch} onReloadShifts={onReloadShifts} showToast={showToast}/>}

      {/* PROFILE TAB */}
      {tab==="profile"&&(
        <div className="fade">
          <div className="card" style={{padding:20,marginBottom:12}}>
            <div className="sec">ข้อมูลส่วนตัว</div>
            <div style={{display:"flex",alignItems:"center",gap:14,marginBottom:18,paddingBottom:18,borderBottom:"1px solid var(--br)"}}>
              <button onClick={()=>setShowEmoji(true)} style={{width:68,height:68,background:"var(--accBg)",border:"2px dashed var(--acc)",borderRadius:18,fontSize:36,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,position:"relative",padding:0}}>
                {isImgAv(pf.avatar)?<img src={pf.avatar} alt="" style={{width:"100%",height:"100%",objectFit:"cover",borderRadius:16}}/>:(pf.avatar||"🐾")}
                <span style={{position:"absolute",bottom:-5,right:-5,background:"var(--acc)",borderRadius:"50%",width:18,height:18,fontSize:9,display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",border:"2px solid var(--bg)"}}>✏</span>
              </button>
              <div style={{flex:1}}>
                <div style={{fontSize:17,fontWeight:800,color:"var(--tx)",marginBottom:3}}>{me.name}</div>
                <div style={{fontSize:12,color:"var(--tx2)",lineHeight:1.9}}>
                  <div>🪪 {me.id} · {me.role==="admin"?"ผู้ดูแล":"พนักงาน"}</div>
                  {me.position&&<div>💼 {me.position}{me.department?` — ${me.department}`:""}</div>}
                  {me.startDate&&<div>📅 เริ่มงาน {fd(me.startDate)}</div>}
                </div>
              </div>
            </div>
            <div style={{display:"grid",gap:12}}>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <div><label className="lbl">อีเมล</label><input value={pf.email} onChange={e=>setPf({...pf,email:e.target.value})} placeholder="email@example.com"/></div>
                <div><label className="lbl">เบอร์โทรศัพท์</label><input value={pf.phone} onChange={e=>setPf({...pf,phone:e.target.value})} placeholder="0xx-xxx-xxxx"/></div>
              </div>
              <div><label className="lbl">หมายเหตุ</label><textarea rows={2} value={pf.note} onChange={e=>setPf({...pf,note:e.target.value})} style={{resize:"vertical"}}/></div>
            </div>
            <button onClick={saveProfile} disabled={busy} style={{marginTop:14,background:"linear-gradient(135deg,var(--acc),var(--acc2))",color:"#fff",padding:"10px 22px",fontWeight:700,borderRadius:10}}>{busy?"กำลังบันทึก...":"บันทึกโปรไฟล์"}</button>
          </div>

          {me.salary&&<div className="card" style={{padding:"16px 20px",marginBottom:12}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <span style={{color:"var(--tx2)",fontSize:13}}>💰 เงินเดือน</span>
              <span className="mono" style={{color:"var(--acc)",fontWeight:700,fontSize:15}}>{Number(me.salary).toLocaleString("th-TH")} ฿</span>
            </div>
          </div>}

          {/* 🔔 Notifications */}
          <div className="card" style={{padding:20,marginBottom:12}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
              <div className="sec" style={{marginBottom:0}}>🔔 การแจ้งเตือน</div>
              <div
                onClick={()=>notifyOn?disableNotify():requestNotifyPermission()}
                style={{width:44,height:24,borderRadius:12,background:notifyOn?"var(--acc)":"var(--card2)",border:`1.5px solid ${notifyOn?"var(--acc)":"var(--br)"}`,position:"relative",cursor:"pointer",transition:"all .2s",flexShrink:0}}
              >
                <div style={{width:18,height:18,borderRadius:"50%",background:"#fff",position:"absolute",top:2,left:notifyOn?22:2,transition:"left .2s",boxShadow:"0 1px 4px rgba(0,0,0,.2)"}}/>
              </div>
            </div>
            <div style={{fontSize:12,color:"var(--tx2)",lineHeight:1.9}}>
              {notifyOn ? (
                <>
                  <div>✅ เปิดแจ้งเตือนแล้ว จะเตือนอัตโนมัติ:</div>
                  <div style={{paddingLeft:14,marginTop:4}}>
                    <div>⏰ ถึงเวลาเข้างาน (ตามกะของคุณ)</div>
                    <div>🍽 ถึงเวลาพัก (หลังเข้างาน 4 ชั่วโมง ตามกะของคุณ)</div>
                    <div>⚠️ พักเกินเวลา — เตือนกลับเข้างาน</div>
                    <div>🔔 ใกล้เวลาเลิกงาน (ตามกะของคุณ)</div>
                  </div>
                  <button onClick={testPush} disabled={testing} style={{marginTop:12,width:"100%",padding:"11px 0",borderRadius:12,border:"1px solid var(--acc)",background:"var(--accBg)",color:"var(--acc)",fontWeight:700,fontSize:13,opacity:testing?.6:1}}>
                    {testing?"กำลังส่ง...":"🔔 ส่งแจ้งเตือนทดสอบ"}
                  </button>
                  <div style={{fontSize:11,color:"var(--tx3)",marginTop:6,lineHeight:1.6}}>กดแล้วล็อกหน้าจอโทรศัพท์ไว้ รอสักครู่ แจ้งเตือนควรเด้งขึ้นมา</div>
                </>
              ) : (
                <div>เปิดเพื่อรับแจ้งเตือนเวลาเข้างาน พักเบรก และเลิกงานอัตโนมัติ (ต้องเปิดแอปค้างไว้)</div>
              )}
            </div>
          </div>

          {/* Change PIN */}
          <div className="card" style={{padding:20}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:showPin?16:0}}>
              <div className="sec" style={{marginBottom:0}}>🔑 เปลี่ยน PIN</div>
              <button onClick={()=>setShowPin(!showPin)} style={{background:"var(--card2)",color:"var(--tx2)",border:"1px solid var(--br)",padding:"5px 12px",fontSize:12}}>{showPin?"ยกเลิก":"เปลี่ยน PIN"}</button>
            </div>
            {showPin&&<div style={{display:"grid",gap:10}}>
              <div><label className="lbl">PIN ใหม่</label><input type="password" placeholder="••••" value={newPin} onChange={e=>setNewPin(e.target.value)}/></div>
              <div><label className="lbl">ยืนยัน PIN ใหม่</label><input type="password" placeholder="••••" value={cfPin} onChange={e=>setCfPin(e.target.value)}/></div>
              <button onClick={changePIN} disabled={busy} style={{background:"linear-gradient(135deg,#5b21b6,#7c3aed)",color:"#fff",padding:10,fontWeight:700,borderRadius:10}}>{busy?"กำลังบันทึก...":"ยืนยันเปลี่ยน PIN"}</button>
            </div>}
          </div>
        </div>
      )}
    </div>
  );
}


// ─── ShiftManager Component ───────────────────────────────────────────────────
function ShiftManager({ employees, gSch, shifts, onReload, showToast }) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [swapPending, setSwapPending] = useState(null); // { empId, date, eff, newType, st, et }

  const getWeekDates = (offset=0) => {
    const now = new Date();
    const bkk = new Date(now.toLocaleString("en-US",{timeZone:"Asia/Bangkok"}));
    const dow = bkk.getDay();
    const mon = new Date(bkk); mon.setDate(bkk.getDate() - (dow===0?6:dow-1) + offset*7);
    return Array.from({length:7},(_,i)=>{ const d=new Date(mon); d.setDate(mon.getDate()+i); return d.toLocaleDateString("en-CA",{timeZone:"Asia/Bangkok"}); });
  };

  const dates = getWeekDates(weekOffset);
  const weekLabel = () => {
    if(weekOffset===0) return "สัปดาห์นี้";
    if(weekOffset===1) return "สัปดาห์หน้า";
    if(weekOffset===-1) return "สัปดาห์ที่แล้ว";
    return `${fd(dates[0])} — ${fd(dates[6])}`;
  };

  const getShift   = (empId,date) => shifts.find(s=>s.empId===empId&&s.date===date)||null;
  const getDefType = (empId,date) => { const emp=employees.find(e=>e.id===empId); const s=getScheduleForDate(date,emp,gSch); return s?"work":"off"; };

  const saveShift = async (empId,date,type,startTime="",endTime="",note="") => {
    setBusy(true);
    const r = await call("saveShift",{empId,date,type,startTime,endTime,note});
    if(r.success){ await onReload(); showToast(true,type==="default"?"รีเซ็ตแล้ว":type==="off"?"🗓 บันทึกวันหยุดแล้ว":"✅ บันทึกวันทำงานแล้ว"); }
    else showToast(false,r.message);
    setBusy(false);
  };

  const saveSwapPair = async (a, b) => {
    setBusy(true);
    const empA = employees.find(e=>e.id===a.empId);
    const empB = employees.find(e=>e.id===b.empId);
    const r1 = await call("saveShift",{empId:a.empId,date:a.date,type:a.newType,startTime:a.st,endTime:a.et,note:b.empId});
    const r2 = await call("saveShift",{empId:b.empId,date:b.date,type:b.newType,startTime:b.st,endTime:b.et,note:a.empId});
    if(r1.success && r2.success){
      await onReload();
      showToast(true,`✅ สลับสำเร็จ! ${empA?.name||a.empId} ↔ ${empB?.name||b.empId}`);
    } else {
      showToast(false,"บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
    setBusy(false);
  };

  const handleCellClick = (emp, date) => {
    if(busy) return;
    const shift   = getShift(emp.id, date);
    const def     = getDefType(emp.id, date);
    const eff     = shift?.type || def;
    const empObj  = employees.find(e=>e.id===emp.id);
    const s2      = getScheduleForDate(date, empObj, gSch);
    const st      = shift?.startTime || s2?.startTime || gSch?.startTime || "08:00";
    const et      = shift?.endTime   || s2?.endTime   || gSch?.endTime   || "20:00";
    const newType = eff==="work" ? "off" : "work";

    if(!swapPending) {
      setSwapPending({ empId:emp.id, date, eff, newType, st, et });
      const empName = employees.find(e=>e.id===emp.id)?.name || emp.id;
      showToast(true, `⏳ เลือก ${empName} วัน ${fd(date)} แล้ว — กดวันของคนที่จะสลับด้วย`);
    } else {
      if(swapPending.empId === emp.id && swapPending.date === date) {
        setSwapPending(null);
        showToast(false,"ยกเลิกการเลือก");
        return;
      }
      const a = swapPending;
      const b = { empId:emp.id, date, eff, newType, st, et };
      setSwapPending(null);
      saveSwapPair(a, b);
    }
  };

  const exportShiftsCSV = () => {
    const rows = [["สัปดาห์","วันที่","วัน","รหัสพนักงาน","ชื่อ","ประเภท","เวลาเข้า","เวลาออก","สลับกับ(รหัส)","สลับกับ(ชื่อ)"]];
    const DAY_TH_FULL = ["อาทิตย์","จันทร์","อังคาร","พุธ","พฤหัสบดี","ศุกร์","เสาร์"];
    shifts.filter(s=>s.type!=="default").forEach(s=>{
      const emp     = employees.find(e=>e.id===s.empId);
      const swapEmp = s.note ? employees.find(e=>e.id===s.note) : null;
      const d       = new Date(s.date+"T12:00:00");
      rows.push([
        s.week||"", s.date, DAY_TH_FULL[d.getDay()],
        s.empId, emp?.name||"",
        s.type==="off"?"สลับหยุด":"สลับมาทำงาน",
        s.startTime||"", s.endTime||"",
        s.note||"",
        swapEmp?.name||""
      ]);
    });
    const dl = v => String(v).includes(",") ? `"${v}"` : v;
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob(["\uFEFF"+rows.map(r=>r.map(dl).join(",")).join("\n")],{type:"text/csv;charset=utf-8;"}));
    a.download=`shifts_export.csv`; a.click();
  };

  const DAY_TH=["จ","อ","พ","พฤ","ศ","ส","อา"];
  const MO=["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
  const sd = d=>{ const x=new Date(d+"T12:00:00"); return `${x.getDate()} ${MO[x.getMonth()]}`; };
  const pendingEmpName = swapPending ? (employees.find(e=>e.id===swapPending.empId)?.name||swapPending.empId) : "";

  return(
    <div className="fade">
      <div className="card2" style={{padding:"11px 14px",marginBottom:14,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
        <button onClick={()=>setWeekOffset(w=>w-1)} style={{background:"var(--card2)",color:"var(--tx2)",border:"1px solid var(--br)",padding:"7px 14px",borderRadius:10}}>← ก่อนหน้า</button>
        <div style={{textAlign:"center"}}>
          <div style={{fontWeight:700,color:"var(--acc)",fontSize:14}}>{weekLabel()}</div>
          <div style={{fontSize:11,color:"var(--tx2)"}}>{fd(dates[0])} – {fd(dates[6])}</div>
        </div>
        <button onClick={()=>setWeekOffset(w=>w+1)} style={{background:"var(--card2)",color:"var(--tx2)",border:"1px solid var(--br)",padding:"7px 14px",borderRadius:10}}>ถัดไป →</button>
      </div>

      <div style={{display:"flex",gap:8,marginBottom:12,flexWrap:"wrap"}}>
        {[["🟢","ทำงาน","var(--accBg)","var(--acc)"],["⬜","หยุด","var(--card2)","var(--tx3)"],["🔄","สลับมาทำ","var(--yellowBg)","var(--yellow)"],["🔴","สลับหยุด","var(--redBg)","var(--red)"]].map(([ic,lb,bg,col])=>(
          <span key={lb} className="pill" style={{background:bg,color:col,border:`1px solid ${col}30`,fontSize:11}}>{ic} {lb}</span>
        ))}
      </div>

      {swapPending && (
        <div style={{background:"var(--yellowBg)",border:"2px solid var(--yellow)",borderRadius:12,padding:"12px 16px",marginBottom:12,display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,animation:"fd .2s ease"}}>
          <div>
            <div style={{fontSize:13,fontWeight:700,color:"var(--yellow)"}}>⏳ รอเลือกวันของอีกฝั่ง</div>
            <div style={{fontSize:12,color:"var(--tx2)",marginTop:2}}>
              เลือก <b style={{color:"var(--tx)"}}>{pendingEmpName}</b> วัน <b style={{color:"var(--tx)"}}>{fd(swapPending.date)}</b> แล้ว — กดวันของคนที่จะสลับด้วยได้เลย
            </div>
          </div>
          <button onClick={()=>setSwapPending(null)} style={{background:"var(--card2)",color:"var(--tx2)",border:"1px solid var(--br)",padding:"6px 12px",fontSize:12,borderRadius:9,flexShrink:0}}>✕ ยกเลิก</button>
        </div>
      )}

      <div style={{display:"flex",justifyContent:"flex-end",marginBottom:10}}>
        <button onClick={exportShiftsCSV} style={{background:"var(--accBg)",color:"var(--acc)",border:"1px solid var(--acc)50",padding:"7px 16px",fontSize:12,fontWeight:700,borderRadius:9}}>⬇ Export CSV</button>
      </div>

      <div style={{overflowX:"auto"}} className="card">
        <table style={{minWidth:520}}>
          <thead>
            <tr>
              <th style={{minWidth:110}}>พนักงาน</th>
              {dates.map((d,i)=>(
                <th key={d} style={{textAlign:"center",minWidth:64,background:d===today()?"var(--accBg)":undefined,color:d===today()?"var(--acc)":undefined,padding:"8px 4px"}}>
                  <div style={{fontSize:13}}>{DAY_TH[i]}</div>
                  <div style={{fontWeight:400,fontSize:10}}>{sd(d)}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {employees.map(emp=>(
              <tr key={emp.id}>
                <td style={{padding:"8px 12px"}}>
                  <div style={{display:"flex",alignItems:"center",gap:8}}>
                    <span style={{fontSize:16}}><AvT v={emp.avatar} name={emp.name}/></span>
                    <div>
                      <div style={{fontWeight:600,fontSize:12,color:"var(--tx)",lineHeight:1.3}}>{emp.name}</div>
                      <div style={{fontSize:9,color:"var(--tx3)"}}>{emp.id}</div>
                    </div>
                  </div>
                </td>
                {dates.map(date=>{
                  const shift    = getShift(emp.id,date);
                  const def      = getDefType(emp.id,date);
                  const eff      = shift?.type||def;
                  const isOv     = !!shift;
                  const isPending= swapPending?.empId===emp.id && swapPending?.date===date;
                  const isTarget = !!swapPending && !isPending;
                  let bg,col,icon;
                  if(isPending)                            {bg="var(--yellowBg)";col="var(--yellow)";icon="⏳";}
                  else if(eff==="work"&&isOv&&def==="off") {bg="var(--yellowBg)";col="var(--yellow)";icon="🔄";}
                  else if(eff==="work")                    {bg="var(--accBg)";   col="var(--acc)";   icon="🟢";}
                  else if(eff==="off"&&isOv&&def==="work") {bg="var(--redBg)";   col="var(--red)";   icon="🔴";}
                  else                                     {bg="var(--card2)";   col="var(--tx3)";   icon="⬜";}
                  return(
                    <td key={date} style={{textAlign:"center",padding:"6px 4px"}}>
                      <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:2}}>
                        <button
                          disabled={busy}
                          onClick={()=>handleCellClick(emp,date)}
                          style={{
                            width:40,height:34,background:bg,color:col,
                            border:`1.5px solid ${isPending?"var(--yellow)":isTarget?"var(--acc)":""+col+"40"}`,
                            borderRadius:9,fontSize:14,cursor:"pointer",
                            position:"relative",transition:"all .15s",
                            boxShadow:isPending?"0 0 0 2px var(--yellow)":isTarget?"0 0 0 2px var(--acc)30":"none",
                          }}>
                          {icon}
                          {isOv&&!isPending&&<span style={{position:"absolute",top:-3,right:-3,width:7,height:7,background:"var(--yellow)",borderRadius:"50%",border:"1px solid var(--bg)"}}/>}
                        </button>
                        {isOv&&(
                          <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:2}}>
                            <button onClick={e=>{e.stopPropagation();saveShift(emp.id,date,"default");}} disabled={busy} style={{background:"none",color:"var(--tx3)",border:"none",fontSize:9,cursor:"pointer",lineHeight:1}}>รีเซ็ต</button>
                            {shift?.note&&(
                              <span style={{fontSize:8,color:"var(--yellow)",maxWidth:44,textAlign:"center",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}
                                title={`สลับกับ: ${employees.find(e=>e.id===shift.note)?.name||shift.note}`}>
                                ↔{employees.find(e=>e.id===shift.note)?.name||shift.note}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card2" style={{padding:"11px 16px",marginTop:12,fontSize:12,color:"var(--tx2)",lineHeight:2}}>
        <b style={{color:"var(--tx)"}}>วิธีสลับวันหยุด</b><br/>
        1. กดวันของ <b>คนแรก</b> → แถบเหลืองจะขึ้นว่า "รอเลือกอีกฝั่ง"<br/>
        2. กดวันของ <b>คนที่สอง</b> → บันทึกทั้งคู่พร้อมชื่อคู่สลับทันที ✅<br/>
        3. กด <b>⬇ Export CSV</b> — คอลัมน์ "สลับกับ(ชื่อ)" จะมีชื่อครบ<br/>
        <span style={{color:"var(--tx3)"}}>กดซ้ำเซลล์เดิม = ยกเลิก · จุดเหลือง = override · ↔ = คู่สลับ · "รีเซ็ต" = กลับค่าเดิม</span>
      </div>
    </div>
  );
}


// ─── Dashboard Component ──────────────────────────────────────────────────────
function Dashboard({ employees, records, gSch }) {
  const [month, setMonth] = useState(today().slice(0,7));
  const staff = employees.filter(e=>e.role!=="admin");
  const MONTHS_TH = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];

  // ─── Compute per-employee stats for selected month ─────────────────────────
  const stats = staff.map(emp => {
    const moRecs = Object.entries(records)
      .filter(([d]) => d.startsWith(month))
      .map(([d, day]) => day[emp.id] ? {date:d, ...day[emp.id]} : null)
      .filter(Boolean);

    const worked   = moRecs.filter(r => r.checkIn && !r.leaveType).length;
    const late     = moRecs.filter(r => {
      if (!r.checkIn) return false;
      const s = getScheduleForDate(r.date, emp, gSch);
      return s && STATUS(r, s).l.startsWith("มาสาย");
    }).length;
    const ot = moRecs.reduce((x,r) => {
      const s = getScheduleForDate(r.date, emp, gSch);
      const res = calcOT(r.checkIn, r.checkOut, r.breakStart, r.breakEnd, s);
      return x + (res?.ot || 0);
    }, 0);
    const leaveUsed = moRecs.filter(r => r.leaveType).length;
    const totalMins = moRecs.reduce((x,r) => x + (dm(r.checkIn,r.checkOut)||0), 0);

    return { emp, worked, late, ot, leaveUsed, totalMins };
  });

  const maxWorked   = Math.max(...stats.map(s=>s.worked), 1);
  const maxOT       = Math.max(...stats.map(s=>s.ot), 1);
  const maxLate     = Math.max(...stats.map(s=>s.late), 1);
  const maxHrs      = Math.max(...stats.map(s=>s.totalMins), 1);

  // ─── Upcoming birthdays ───────────────────────────────────────────────────
  const upcomingBdays = staff
    .filter(e => e.birthday)
    .map(e => {
      const bday = e.birthday.slice(5); // MM-DD
      const thisYear = new Date().getFullYear();
      const todayStr = new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Bangkok"});
      const bdayDate = new Date(`${thisYear}-${bday}T12:00:00`);
      const todayDate = new Date(todayStr+"T12:00:00");
      let diff = Math.round((bdayDate - todayDate)/(1000*60*60*24));
      if (diff < 0) diff += 365; // next year
      return { ...e, diff, bdayDate };
    })
    .sort((a,b) => a.diff - b.diff)
    .slice(0, 5);

  // ─── Bar chart helper ─────────────────────────────────────────────────────
  const BarChart = ({ data, maxVal, color, label, fmt }) => (
    <div className="card" style={{padding:"16px 20px",flex:1,minWidth:280}}>
      <div className="sec" style={{marginBottom:14}}>{label}</div>
      <div style={{display:"flex",flexDirection:"column",gap:10}}>
        {data.map(({emp,val},i) => {
          const pct = maxVal > 0 ? (val/maxVal)*100 : 0;
          return (
            <div key={emp.id} style={{display:"flex",alignItems:"center",gap:10}}>
              <span style={{fontSize:16,flexShrink:0}}><AvT v={emp.avatar} name={emp.name}/></span>
              <div style={{fontSize:11,color:"var(--tx2)",width:70,flexShrink:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{emp.name}</div>
              <div style={{flex:1,height:20,background:"var(--card2)",borderRadius:10,overflow:"hidden",position:"relative"}}>
                <div style={{height:"100%",width:`${pct}%`,background:color,borderRadius:10,
                  transition:"width .6s ease",minWidth:pct>0?4:0}}/>
              </div>
              <div style={{fontSize:11,fontWeight:700,color,minWidth:36,textAlign:"right"}}>{fmt(val)}</div>
            </div>
          );
        })}
        {data.length===0&&<div style={{fontSize:13,color:"var(--tx3)",textAlign:"center",padding:20}}>ไม่มีข้อมูล</div>}
      </div>
    </div>
  );

  // ─── Donut chart for today status ──────────────────────────────────────────
  const todayStats = (() => {
    const d = today();
    const working = staff.filter(e=> records[d]?.[e.id]?.checkIn && !records[d]?.[e.id]?.checkOut && !records[d]?.[e.id]?.leaveType).length;
    const done    = staff.filter(e=> records[d]?.[e.id]?.checkOut).length;
    const onBreak = staff.filter(e=> records[d]?.[e.id]?.breakStart && !records[d]?.[e.id]?.breakEnd && !records[d]?.[e.id]?.checkOut).length;
    const absent  = staff.length - working - done - onBreak;
    return { working, done, onBreak, absent };
  })();

  const DonutSlice = ({pct, color, offset}) => {
    const r=36, circ=2*Math.PI*r;
    const dash = pct*circ/100;
    return <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="14"
      strokeDasharray={`${dash} ${circ-dash}`} strokeDashoffset={-offset*circ/100}
      style={{transformOrigin:"50px 50px",transform:"rotate(-90deg)",transition:"all .6s"}}/>;
  };

  const donutData = [
    {v:todayStats.working, col:"var(--acc)",   lbl:"ทำงาน"},
    {v:todayStats.onBreak, col:"var(--yellow)", lbl:"พักอยู่"},
    {v:todayStats.done,    col:"var(--tx3)",    lbl:"เลิกงาน"},
    {v:todayStats.absent,  col:"var(--redBg)",  lbl:"ยังไม่เข้า"},
  ];
  let donutOffset = 0;

  const yr = new Date().getFullYear();
  const moLabel = MONTHS_TH[parseInt(month.slice(5,7))-1] + " " + (yr+543);

  return (
    <div className="fade">
      {/* Month selector */}
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:18}}>
        <input type="month" value={month} onChange={e=>setMonth(e.target.value)}
          style={{width:160}}/>
        <span style={{fontSize:13,color:"var(--tx2)"}}>📊 รายงานประจำเดือน {moLabel}</span>
      </div>

      {/* Top row: Donut + Birthdays */}
      <div style={{display:"flex",gap:14,marginBottom:14,flexWrap:"wrap"}}>
        {/* Today donut */}
        <div className="card" style={{padding:"16px 20px",minWidth:200}}>
          <div className="sec" style={{marginBottom:12}}>สถานะทีมวันนี้</div>
          <div style={{display:"flex",alignItems:"center",gap:16}}>
            <svg width="100" height="100" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="36" fill="none" stroke="var(--card2)" strokeWidth="14"/>
              {donutData.map((d,i) => {
                const pct = staff.length > 0 ? d.v/staff.length*100 : 0;
                const el = <DonutSlice key={i} pct={pct} color={d.col} offset={donutOffset}/>;
                donutOffset += pct;
                return el;
              })}
              <text x="50" y="55" textAnchor="middle" fontSize="18" fontWeight="700"
                fill="var(--tx)">{staff.length}</text>
            </svg>
            <div style={{display:"flex",flexDirection:"column",gap:7}}>
              {donutData.map((d,i)=>(
                <div key={i} style={{display:"flex",alignItems:"center",gap:7,fontSize:12}}>
                  <span style={{width:10,height:10,borderRadius:"50%",background:d.col,display:"inline-block",flexShrink:0}}/>
                  <span style={{color:"var(--tx2)"}}>{d.lbl}</span>
                  <span style={{fontWeight:700,color:"var(--tx)",marginLeft:"auto",paddingLeft:8}}>{d.v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Upcoming birthdays */}
        <div className="card" style={{padding:"16px 20px",flex:1,minWidth:220}}>
          <div className="sec" style={{marginBottom:12}}>🎂 วันเกิดที่กำลังจะมาถึง</div>
          {upcomingBdays.length === 0
            ? <div style={{fontSize:13,color:"var(--tx3)",textAlign:"center",padding:20}}>ยังไม่มีข้อมูลวันเกิด</div>
            : <div style={{display:"flex",flexDirection:"column",gap:8}}>
                {upcomingBdays.map(e=>(
                  <div key={e.id} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 10px",
                    background:e.diff===0?"var(--accBg)":"var(--card2)",borderRadius:10,
                    border:e.diff===0?"1.5px solid var(--acc)":"1px solid var(--br)"}}>
                    <span style={{fontSize:22}}><AvT v={e.avatar} name={e.name}/></span>
                    <div style={{flex:1}}>
                      <div style={{fontSize:13,fontWeight:600,color:"var(--tx)"}}>{e.name}</div>
                      <div style={{fontSize:10,color:"var(--tx2)"}}>
                        🎂 {e.birthday?.slice(5).replace("-","/")} {e.birthday?.slice(0,4)&&`(${new Date().getFullYear()-parseInt(e.birthday.slice(0,4))} ปี)`}
                      </div>
                    </div>
                    <div style={{textAlign:"right"}}>
                      {e.diff===0
                        ? <span className="pill" style={{background:"var(--accBg)",color:"var(--acc)"}}>🎉 วันนี้!</span>
                        : <span style={{fontSize:11,color:"var(--tx2)",fontWeight:600}}>อีก {e.diff} วัน</span>
                      }
                    </div>
                  </div>
                ))}
              </div>
          }
        </div>
      </div>

      {/* Bar charts grid */}
      <div style={{display:"flex",gap:14,flexWrap:"wrap",marginBottom:14}}>
        <BarChart label="📅 วันที่เข้างาน/เดือน"
          data={stats.map(s=>({emp:s.emp,val:s.worked}))}
          maxVal={maxWorked} color="var(--acc)"
          fmt={v=>`${v} วัน`}/>
        <BarChart label="⏰ OT สะสม/เดือน"
          data={stats.map(s=>({emp:s.emp,val:s.ot}))}
          maxVal={maxOT} color="var(--orange)"
          fmt={v=>v>0?hm(v):"—"}/>
      </div>
      <div style={{display:"flex",gap:14,flexWrap:"wrap",marginBottom:14}}>
        <BarChart label="🐢 มาสาย/เดือน"
          data={stats.map(s=>({emp:s.emp,val:s.late}))}
          maxVal={maxLate} color="var(--yellow)"
          fmt={v=>`${v} ครั้ง`}/>
        <BarChart label="⏱ ชม.รวม/เดือน"
          data={stats.map(s=>({emp:s.emp,val:s.totalMins}))}
          maxVal={maxHrs} color="var(--acc2)"
          fmt={v=>hm(v)}/>
      </div>

      {/* Summary table */}
      <div className="card" style={{overflow:"hidden"}}>
        <table>
          <thead><tr>
            <th>พนักงาน</th>
            <th style={{textAlign:"center"}}>📅 เข้างาน</th>
            <th style={{textAlign:"center"}}>🐢 มาสาย</th>
            <th style={{textAlign:"center"}}>🌿 ลา</th>
            <th style={{textAlign:"center"}}>⏱ ชม.รวม</th>
            <th style={{textAlign:"center"}}>🔥 OT</th>
          </tr></thead>
          <tbody>
            {stats.map(({emp,worked,late,leaveUsed,totalMins,ot})=>(
              <tr key={emp.id}>
                <td><div style={{display:"flex",alignItems:"center",gap:8}}>
                  <span style={{fontSize:18}}><AvT v={emp.avatar} name={emp.name}/></span>
                  <div>
                    <div style={{fontWeight:600,fontSize:13}}>{emp.name}</div>
                    <div style={{fontSize:10,color:"var(--tx3)"}}>{emp.id}</div>
                  </div>
                </div></td>
                <td style={{textAlign:"center"}}><span className="pill" style={{background:"var(--accBg)",color:"var(--acc)",fontSize:11}}>{worked} วัน</span></td>
                <td style={{textAlign:"center"}}>{late>0?<span className="pill" style={{background:"var(--yellowBg)",color:"var(--yellow)",fontSize:11}}>{late} ครั้ง</span>:<span style={{color:"var(--tx3)",fontSize:12}}>—</span>}</td>
                <td style={{textAlign:"center"}}>{leaveUsed>0?<span className="pill" style={{background:"var(--purpleBg)",color:"var(--purple)",fontSize:11}}>{leaveUsed} วัน</span>:<span style={{color:"var(--tx3)",fontSize:12}}>—</span>}</td>
                <td style={{textAlign:"center"}} className="mono">{hm(totalMins)}</td>
                <td style={{textAlign:"center"}}>{ot>0?<span className="pill" style={{background:"var(--orangeBg)",color:"var(--orange)",fontSize:11}}>🔥 {hm(ot)}</span>:<span style={{color:"var(--tx3)",fontSize:12}}>—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Admin Panel ──────────────────────────────────────────────────────────────
// ─── รายงานเวลาทำงาน (Timesheet) — สำหรับทำเงินเดือน ─────────────────────────
// ใช้กติกาเดียวกับทั้งแอป: ชม.ทำงานสุทธิ = (ออก − เข้า) − พัก (หักขั้นต่ำตามโควต้าพัก)
// OT ใช้ calcOT เดิม · สาย = เข้าเกินเวลาเริ่ม + ผ่อนผัน (นับนาทีจากเวลาเริ่มกะ)
const LEAVE_TH = {sick:"ลาป่วย",personal:"ลากิจ",vacation:"ลาพักร้อน",holiday:"ลานักขัตฤกษ์"};
const minsOfDay = iso => { const d=new Date(iso); return d.getHours()*60+d.getMinutes(); };
const hdec = m => ((m||0)/60).toFixed(2);
const hmz = m => m ? hm(m) : "—";
const monthDates = ym => { const [y,m]=ym.split("-").map(Number); const n=new Date(y,m,0).getDate(); return Array.from({length:n},(_,i)=>`${ym}-${String(i+1).padStart(2,"0")}`); };
const fmtMonthTH = ym => { const [y,m]=ym.split("-").map(Number); return new Date(y,m-1,15).toLocaleDateString("th-TH",{month:"long",year:"numeric"}); };

const ATT_KIND = {
  work:        { c:"var(--acc)",    bg:"var(--accBg)" },
  late:        { c:"var(--yellow)", bg:"var(--yellowBg)" },
  early:       { c:"var(--orange)", bg:"var(--orangeBg)" },
  working:     { c:"var(--acc)",    bg:"var(--accBg)" },
  incomplete:  { c:"var(--orange)", bg:"var(--orangeBg)" },
  holidayWork: { c:"var(--purple)", bg:"var(--purpleBg)" },
  leave:       { c:"var(--purple)", bg:"var(--purpleBg)" },
  leavePending:{ c:"var(--yellow)", bg:"var(--yellowBg)" },
  absent:      { c:"var(--red)",    bg:"var(--redBg)" },
  off:         { c:"var(--tx3)",    bg:"transparent" },
  notyet:      { c:"var(--tx2)",    bg:"transparent" },
  future:      { c:"var(--tx3)",    bg:"transparent" },
};

// คำนวณ 1 คน 1 วัน
const attDay = (date, emp, rec, gSch) => {
  const s = getScheduleForDate(date, emp, gSch);
  const r = rec || {};
  const t = today();
  const o = { date, emp, s, in:r.checkIn||null, out:r.checkOut||null, bStart:r.breakStart||null, bEnd:r.breakEnd||null,
    breakMins:dm(r.breakStart,r.breakEnd), workMins:0, lateMins:0, earlyMins:0, otMins:0, holMins:0, overBreak:0,
    leave:null, leaveStatus:null, kind:"", label:"" };
  const leaveLbl = r.leaveType ? (LEAVE_TH[r.leaveType]||"ลา") : "";
  if (r.leaveType) { o.leave=r.leaveType; o.leaveStatus=r.leaveStatus||"pending"; }

  if (r.checkIn) {
    if (s) {
      const cin = minsOfDay(r.checkIn), st = timeToMins(s.startTime);
      if (cin > st + (s.graceMins??15)) o.lateMins = cin - st;
    }
    if (!r.checkOut) {
      o.kind = date < t ? "incomplete" : "working";
      o.label = date < t ? "ลืมเช็คเอาท์" : "กำลังทำงาน";
    } else if (!s) {
      // มาทำงานวันหยุด → นับเป็นชั่วโมงวันหยุดแยกไว้
      o.workMins = Math.max(0, (dm(r.checkIn,r.checkOut)||0) - (o.breakMins||0));
      o.holMins = o.workMins;
      o.kind = "holidayWork"; o.label = "ทำงานวันหยุด";
    } else {
      const c = calcOT(r.checkIn, r.checkOut, r.breakStart, r.breakEnd, s);
      o.workMins = Math.max(0, c?.net||0); o.otMins = c?.ot||0; o.overBreak = c?.overBreak||0;
      const end = timeToMins(s.endTime), cout = minsOfDay(r.checkOut);
      if (cout < end) o.earlyMins = end - cout;
      o.kind = o.lateMins ? "late" : o.earlyMins ? "early" : "work";
      o.label = o.lateMins&&o.earlyMins ? "สาย+ออกก่อน" : o.lateMins ? "มาสาย" : o.earlyMins ? "ออกก่อนเวลา" : "ปกติ";
    }
    if (leaveLbl) o.label += ` · ${leaveLbl}`;
    return o;
  }
  if (r.leaveType && o.leaveStatus !== "rejected") {
    o.kind = o.leaveStatus==="approved" ? "leave" : "leavePending";
    o.label = leaveLbl + (o.leaveStatus==="approved" ? "" : " (รออนุมัติ)");
    return o;
  }
  if (!s)            { o.kind="off";    o.label="วันหยุด"; }
  else if (date < t) { o.kind="absent"; o.label = r.leaveType ? `ขาดงาน (${leaveLbl}ไม่อนุมัติ)` : "ขาดงาน"; }
  else if (date===t) { o.kind="notyet"; o.label="ยังไม่เข้างาน"; }
  else               { o.kind="future"; o.label=""; }
  return o;
};

const attSum = days => days.reduce((a,d)=>{
  if (d.s && d.kind!=="future") a.sched++;
  if (d.in) a.present++;
  if (d.kind==="absent") a.absent++;
  if (d.kind==="leave") { a.leave++; a.leaveBy[d.leave]=(a.leaveBy[d.leave]||0)+1; }
  if (d.kind==="leavePending") a.leavePending++;
  if (d.kind==="incomplete") a.incomplete++;
  if (d.lateMins)  { a.lateN++;  a.late  += d.lateMins; }
  if (d.earlyMins) { a.earlyN++; a.early += d.earlyMins; }
  a.work += d.workMins; a.ot += d.otMins; a.hol += d.holMins; a.overBreak += d.overBreak;
  return a;
},{sched:0,present:0,absent:0,leave:0,leaveBy:{},leavePending:0,incomplete:0,lateN:0,late:0,earlyN:0,early:0,work:0,ot:0,hol:0,overBreak:0});

const downloadCSV = (name, rows) => {
  const q = v => { const s = v==null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g,'""')}"` : s; };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿"+rows.map(r=>r.map(q).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8;"}));
  a.download = name; a.click();
};
const DETAIL_HEAD = ["วันที่","วัน","รหัส","ชื่อ","ตำแหน่ง","กะ","เข้างาน","ออกงาน","เริ่มพัก","เลิกพัก","พัก(นาที)","ชม.ทำงาน","ชม.ทำงาน(ทศนิยม)","สาย(นาที)","ออกก่อน(นาที)","OT","OT(ทศนิยม)","ทำงานวันหยุด(ทศนิยม)","สถานะ"];
const detailRow = d => [d.date, DAYS_TH[new Date(d.date+"T12:00:00").getDay()], d.emp.id, d.emp.name, d.emp.position||"",
  d.s?`${d.s.startTime}-${d.s.endTime}`:"หยุด", d.in?ft(d.in):"", d.out?ft(d.out):"", d.bStart?ft(d.bStart):"", d.bEnd?ft(d.bEnd):"",
  d.breakMins??"", d.workMins?hm(d.workMins):"", hdec(d.workMins), d.lateMins||0, d.earlyMins||0, d.otMins?hm(d.otMins):"", hdec(d.otMins), hdec(d.holMins), d.label];
const SUM_HEAD = ["รหัส","ชื่อ","ตำแหน่ง","แผนก","วันทำงานตามตาราง","วันมาทำงาน","ขาดงาน","ลาป่วย","ลากิจ","ลาพักร้อน","ลานักขัตฤกษ์","ลารออนุมัติ","สาย(ครั้ง)","สาย(นาที)","ออกก่อน(ครั้ง)","ออกก่อน(นาที)","ลืมเช็คเอาท์","ชม.ทำงานรวม","ชม.ทำงานรวม(ทศนิยม)","OT รวม","OT(ทศนิยม)","ทำงานวันหยุด(ทศนิยม)","พักเกิน(นาที)"];
const sumRow = (e,s) => [e.id,e.name,e.position||"",e.department||"",s.sched,s.present,s.absent,s.leaveBy.sick||0,s.leaveBy.personal||0,s.leaveBy.vacation||0,s.leaveBy.holiday||0,s.leavePending,
  s.lateN,s.late,s.earlyN,s.early,s.incomplete,hm(s.work),hdec(s.work),s.ot?hm(s.ot):"0:00",hdec(s.ot),hdec(s.hol),s.overBreak];

function AttPill({d}){
  if(!d.label) return <span style={{color:"var(--tx3)"}}>—</span>;
  const k = ATT_KIND[d.kind]||ATT_KIND.off;
  return <span className="pill" style={{color:k.c,background:k.bg,whiteSpace:"nowrap"}}>{d.label}</span>;
}
function EmpCell({e,sub}){
  return(
    <div style={{display:"flex",alignItems:"center",gap:10,minWidth:150}}>
      <div style={{width:32,height:32,borderRadius:10,background:"var(--card2)",display:"flex",alignItems:"center",justifyContent:"center",overflow:"hidden",flexShrink:0}}><AvatarImg src={e.avatar} size={32} name={e.name}/></div>
      <div style={{minWidth:0}}>
        <div style={{fontWeight:600,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{e.name}</div>
        <div style={{fontSize:11,color:"var(--tx3)"}}>{sub??e.id}</div>
      </div>
    </div>
  );
}
function Kpi({label,value,sub,color="var(--tx)"}){
  return(
    <div className="card2" style={{padding:"12px 14px"}}>
      <div style={{fontSize:11,color:"var(--tx2)",marginBottom:4}}>{label}</div>
      <div className="mono" style={{fontSize:20,fontWeight:700,color,lineHeight:1.1}}>{value}</div>
      {sub&&<div style={{fontSize:10,color:"var(--tx3)",marginTop:3}}>{sub}</div>}
    </div>
  );
}

function TimesheetReport({ employees, records, gSch }){
  const staff = employees.filter(e=>e.role!=="admin");
  const [mode,setMode]   = useState("day");      // day | month
  const [date,setDate]   = useState(today());
  const [month,setMonth] = useState(today().slice(0,7));
  const [empId,setEmpId] = useState("all");

  const moveDay = n => { const d=new Date(date+"T12:00:00"); d.setDate(d.getDate()+n); setDate(d.toLocaleDateString("en-CA")); };
  const moveMonth = n => { const [y,m]=month.split("-").map(Number); const d=new Date(y,m-1+n,1); setMonth(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`); };
  const openEmpMonth = (id, ym) => { setMode("month"); setEmpId(id); if(ym) setMonth(ym); };

  const dates   = monthDates(month);
  const empDays = e => dates.map(d=>attDay(d,e,records[d]?.[e.id],gSch));

  const navBtn = {background:"var(--card2)",border:"1px solid var(--br2)",color:"var(--tx)",width:40,minHeight:44,fontSize:16,flexShrink:0};
  const segBtn = on => ({padding:"8px 16px",minHeight:38,fontSize:13,fontWeight:700,background:on?"var(--card)":"transparent",color:on?"var(--acc)":"var(--tx2)",boxShadow:on?"var(--shadow)":"none"});
  const csvBtn = {background:"var(--accBg)",color:"var(--acc)",border:"1px solid var(--acc)",padding:"0 14px",minHeight:40,fontSize:12,fontWeight:700,whiteSpace:"nowrap"};
  const num = {textAlign:"right",fontVariantNumeric:"tabular-nums",whiteSpace:"nowrap"};
  const mono = {fontFamily:"'JetBrains Mono',monospace",fontSize:12,whiteSpace:"nowrap"};

  // ── Toolbar ──
  const toolbar = (
    <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center",marginBottom:12}}>
      <div style={{display:"flex",gap:4,padding:4,background:"var(--card2)",border:"1px solid var(--br)",borderRadius:12}}>
        <button onClick={()=>setMode("day")}   style={segBtn(mode==="day")}>รายวัน</button>
        <button onClick={()=>setMode("month")} style={segBtn(mode==="month")}>รายเดือน</button>
      </div>
      {mode==="day" ? (
        <div style={{display:"flex",gap:6,alignItems:"center"}}>
          <button onClick={()=>moveDay(-1)} style={navBtn} aria-label="วันก่อนหน้า">‹</button>
          <input type="date" value={date} onChange={e=>e.target.value&&setDate(e.target.value)} style={{width:170,padding:"9px 12px"}}/>
          <button onClick={()=>moveDay(1)} style={navBtn} aria-label="วันถัดไป">›</button>
          {date!==today()&&<button onClick={()=>setDate(today())} style={{...navBtn,width:"auto",padding:"0 12px",fontSize:12}}>วันนี้</button>}
        </div>
      ) : (
        <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}>
          <button onClick={()=>moveMonth(-1)} style={navBtn} aria-label="เดือนก่อนหน้า">‹</button>
          <input type="month" value={month} onChange={e=>e.target.value&&setMonth(e.target.value)} style={{width:170,padding:"9px 12px"}}/>
          <button onClick={()=>moveMonth(1)} style={navBtn} aria-label="เดือนถัดไป">›</button>
          <select value={empId} onChange={e=>setEmpId(e.target.value)} style={{width:200,padding:"9px 12px"}}>
            <option value="all">👥 ทุกคน (สรุป)</option>
            {staff.map(e=><option key={e.id} value={e.id}>{e.name} · {e.id}</option>)}
          </select>
        </div>
      )}
    </div>
  );

  // ── รายวัน ──
  if (mode==="day") {
    const rows = staff.map(e=>attDay(date,e,records[date]?.[e.id],gSch));
    const s = attSum(rows);
    const offN = rows.filter(d=>d.kind==="off").length;
    return(
      <div className="fade">
        {toolbar}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginBottom:10,flexWrap:"wrap"}}>
          <div style={{fontSize:15,fontWeight:700}}>{new Date(date+"T12:00:00").toLocaleDateString("th-TH",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}</div>
          <button style={csvBtn} onClick={()=>downloadCSV(`timesheet_${date}.csv`,[DETAIL_HEAD,...rows.map(detailRow)])}>⬇ CSV วันนี้</button>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(120px,1fr))",gap:8,marginBottom:12}}>
          <Kpi label="มาทำงาน" value={`${s.present}/${s.sched||0}`} sub="คน / ตามตาราง" color="var(--acc)"/>
          <Kpi label="มาสาย" value={s.lateN} sub={s.late?`รวม ${s.late} นาที`:" "} color={s.lateN?"var(--yellow)":"var(--tx3)"}/>
          <Kpi label="ขาดงาน" value={s.absent} color={s.absent?"var(--red)":"var(--tx3)"}/>
          <Kpi label="ลา" value={s.leave+s.leavePending} sub={s.leavePending?`รออนุมัติ ${s.leavePending}`:" "} color={s.leave+s.leavePending?"var(--purple)":"var(--tx3)"}/>
          <Kpi label="วันหยุด" value={offN} color="var(--tx3)"/>
          <Kpi label="ชม.ทำงานรวม" value={hm(s.work)} sub={s.ot?`OT ${hm(s.ot)}`:" "} color="var(--tx)"/>
        </div>
        <div className="card" style={{overflowX:"auto",padding:0}}>
          <table style={{minWidth:900}}>
            <thead><tr>
              <th>พนักงาน</th><th>กะ</th><th>เข้า</th><th>ออก</th><th>พัก</th>
              <th style={num}>ชม.ทำงาน</th><th style={num}>สาย</th><th style={num}>ออกก่อน</th><th style={num}>OT</th><th>สถานะ</th>
            </tr></thead>
            <tbody>
              {rows.map(d=>(
                <tr key={d.emp.id} onClick={()=>openEmpMonth(d.emp.id,date.slice(0,7))} style={{cursor:"pointer",opacity:d.kind==="off"?.6:1}} title="ดูรายเดือนของคนนี้">
                  <td><EmpCell e={d.emp}/></td>
                  <td style={mono}>{d.s?`${d.s.startTime}–${d.s.endTime}`:"หยุด"}</td>
                  <td style={{...mono,color:d.lateMins?"var(--yellow)":"var(--tx)"}}>{d.in?ft(d.in):"—"}</td>
                  <td style={{...mono,color:d.earlyMins?"var(--orange)":"var(--tx)"}}>{d.out?ft(d.out):"—"}</td>
                  <td style={mono}>{d.bStart?`${ft(d.bStart)}–${d.bEnd?ft(d.bEnd):"…"}`:"—"}{d.breakMins!=null&&<span style={{color:d.overBreak?"var(--red)":"var(--tx3)",marginLeft:6}}>({d.breakMins}น.)</span>}</td>
                  <td style={{...num,...mono,fontWeight:700}}>{hmz(d.workMins)}</td>
                  <td style={{...num,...mono,color:d.lateMins?"var(--yellow)":"var(--tx3)"}}>{d.lateMins?`${d.lateMins}น.`:"—"}</td>
                  <td style={{...num,...mono,color:d.earlyMins?"var(--orange)":"var(--tx3)"}}>{d.earlyMins?`${d.earlyMins}น.`:"—"}</td>
                  <td style={{...num,...mono,color:d.otMins?"var(--orange)":"var(--tx3)"}}>{hmz(d.otMins)}</td>
                  <td><AttPill d={d}/></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{fontSize:11,color:"var(--tx3)",marginTop:8}}>กดที่ชื่อพนักงานเพื่อดูรายงานทั้งเดือนของคนนั้น</div>
      </div>
    );
  }

  // ── รายเดือน: สรุปทุกคน ──
  const sel = staff.find(e=>e.id===empId);
  if (!sel) {
    const all = staff.map(e=>{ const days=empDays(e); return {e,days,s:attSum(days)}; });
    const tot = attSum(all.flatMap(x=>x.days));
    return(
      <div className="fade">
        {toolbar}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginBottom:10,flexWrap:"wrap"}}>
          <div style={{fontSize:15,fontWeight:700}}>สรุปเวลาทำงาน · {fmtMonthTH(month)}</div>
          <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
            <button style={csvBtn} onClick={()=>downloadCSV(`payroll_summary_${month}.csv`,[SUM_HEAD,...all.map(x=>sumRow(x.e,x.s))])}>⬇ CSV สรุปเงินเดือน</button>
            <button style={{...csvBtn,background:"var(--card2)",color:"var(--tx2)",borderColor:"var(--br2)"}} onClick={()=>downloadCSV(`timesheet_${month}_all.csv`,[DETAIL_HEAD,...all.flatMap(x=>x.days.filter(d=>d.kind!=="future").map(detailRow))])}>⬇ CSV รายวันทุกคน</button>
          </div>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(120px,1fr))",gap:8,marginBottom:12}}>
          <Kpi label="ชม.ทำงานรวม" value={hm(tot.work)} sub={`${hdec(tot.work)} ชม.`}/>
          <Kpi label="OT รวม" value={tot.ot?hm(tot.ot):"0:00"} sub={`${hdec(tot.ot)} ชม.`} color="var(--orange)"/>
          <Kpi label="มาสาย" value={`${tot.lateN} ครั้ง`} sub={`รวม ${tot.late} นาที`} color={tot.lateN?"var(--yellow)":"var(--tx3)"}/>
          <Kpi label="ขาดงาน" value={`${tot.absent} วัน`} color={tot.absent?"var(--red)":"var(--tx3)"}/>
          <Kpi label="ลา" value={`${tot.leave} วัน`} sub={tot.leavePending?`รออนุมัติ ${tot.leavePending}`:" "} color={tot.leave?"var(--purple)":"var(--tx3)"}/>
          <Kpi label="ลืมเช็คเอาท์" value={`${tot.incomplete} ครั้ง`} sub="ต้องแก้ก่อนปิดงวด" color={tot.incomplete?"var(--orange)":"var(--tx3)"}/>
        </div>
        <div className="card" style={{overflowX:"auto",padding:0}}>
          <table style={{minWidth:960}}>
            <thead><tr>
              <th>พนักงาน</th><th style={num}>มา/ตาราง</th><th style={num}>ขาด</th><th style={num}>ลา</th>
              <th style={num}>สาย</th><th style={num}>ออกก่อน</th><th style={num}>ลืมออก</th>
              <th style={num}>ชม.ทำงาน</th><th style={num}>OT</th><th style={num}>วันหยุด</th><th></th>
            </tr></thead>
            <tbody>
              {all.map(({e,s})=>(
                <tr key={e.id} onClick={()=>setEmpId(e.id)} style={{cursor:"pointer"}}>
                  <td><EmpCell e={e} sub={[e.id,e.position].filter(Boolean).join(" · ")}/></td>
                  <td style={{...num,...mono}}>{s.present}/{s.sched}</td>
                  <td style={{...num,...mono,color:s.absent?"var(--red)":"var(--tx3)"}}>{s.absent||"—"}</td>
                  <td style={{...num,...mono,color:s.leave?"var(--purple)":"var(--tx3)"}}>{s.leave||"—"}{s.leavePending?<span style={{color:"var(--yellow)"}}> +{s.leavePending}⏳</span>:null}</td>
                  <td style={{...num,...mono,color:s.lateN?"var(--yellow)":"var(--tx3)"}}>{s.lateN?`${s.lateN} (${s.late}น.)`:"—"}</td>
                  <td style={{...num,...mono,color:s.earlyN?"var(--orange)":"var(--tx3)"}}>{s.earlyN?`${s.earlyN} (${s.early}น.)`:"—"}</td>
                  <td style={{...num,...mono,color:s.incomplete?"var(--orange)":"var(--tx3)"}}>{s.incomplete||"—"}</td>
                  <td style={{...num,...mono,fontWeight:700}}>{hm(s.work)}</td>
                  <td style={{...num,...mono,color:s.ot?"var(--orange)":"var(--tx3)"}}>{hmz(s.ot)}</td>
                  <td style={{...num,...mono,color:s.hol?"var(--purple)":"var(--tx3)"}}>{hmz(s.hol)}</td>
                  <td style={{color:"var(--acc)",fontWeight:700}}>›</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{fontSize:11,color:"var(--tx3)",marginTop:8,lineHeight:1.7}}>
          ชม.ทำงาน = เวลาออก − เข้า − เวลาพัก (หักขั้นต่ำตามโควต้าพัก) · OT ตามกติกาเดิมของแอป · "วันหยุด" = ชั่วโมงที่มาทำงานในวันหยุด · กดที่ชื่อเพื่อดูรายละเอียดรายวัน
        </div>
      </div>
    );
  }

  // ── รายเดือน: รายคน (Timesheet) ──
  const days = empDays(sel);
  const s = attSum(days);
  return(
    <div className="fade">
      {toolbar}
      <div className="card" style={{padding:16,marginBottom:12,display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
        <div style={{display:"flex",alignItems:"center",gap:12}}>
          <button onClick={()=>setEmpId("all")} style={{...navBtn,width:36,minHeight:36}} aria-label="กลับไปสรุปทุกคน">‹</button>
          <EmpCell e={sel} sub={[sel.id,sel.position,sel.department].filter(Boolean).join(" · ")}/>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
          <div style={{fontSize:13,color:"var(--tx2)"}}>Timesheet · {fmtMonthTH(month)}</div>
          <button style={csvBtn} onClick={()=>downloadCSV(`timesheet_${month}_${sel.id}.csv`,[DETAIL_HEAD,...days.filter(d=>d.kind!=="future").map(detailRow),[],SUM_HEAD,sumRow(sel,s)])}>⬇ CSV</button>
        </div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(120px,1fr))",gap:8,marginBottom:12}}>
        <Kpi label="วันมาทำงาน" value={`${s.present}/${s.sched}`} sub="วัน / ตามตาราง" color="var(--acc)"/>
        <Kpi label="ชม.ทำงานรวม" value={hm(s.work)} sub={`${hdec(s.work)} ชม.`}/>
        <Kpi label="OT" value={s.ot?hm(s.ot):"0:00"} sub={`${hdec(s.ot)} ชม.`} color={s.ot?"var(--orange)":"var(--tx3)"}/>
        <Kpi label="มาสาย" value={`${s.lateN} ครั้ง`} sub={`รวม ${s.late} นาที`} color={s.lateN?"var(--yellow)":"var(--tx3)"}/>
        <Kpi label="ขาดงาน" value={`${s.absent} วัน`} color={s.absent?"var(--red)":"var(--tx3)"}/>
        <Kpi label="ลา" value={`${s.leave} วัน`} sub={Object.entries(s.leaveBy).map(([k,v])=>`${LEAVE_TH[k]||k} ${v}`).join(" · ")||" "} color={s.leave?"var(--purple)":"var(--tx3)"}/>
      </div>
      <div className="card" style={{overflowX:"auto",padding:0}}>
        <table style={{minWidth:920}}>
          <thead><tr>
            <th>วันที่</th><th>กะ</th><th>เข้า</th><th>ออก</th><th>พัก</th>
            <th style={num}>ชม.ทำงาน</th><th style={num}>สาย</th><th style={num}>ออกก่อน</th><th style={num}>OT</th><th>สถานะ</th>
          </tr></thead>
          <tbody>
            {days.map(d=>{
              const dow = new Date(d.date+"T12:00:00").getDay();
              const isToday = d.date===today();
              return(
                <tr key={d.date} style={{opacity:d.kind==="off"||d.kind==="future"?.55:1,background:isToday?"var(--accBg)":undefined}}>
                  <td style={{whiteSpace:"nowrap"}}><span className="mono" style={{fontSize:12}}>{d.date.slice(8)}</span> <span style={{fontSize:12,color:dow===0||dow===6?"var(--red)":"var(--tx2)"}}>{DAYS_TH[dow]}</span></td>
                  <td style={mono}>{d.s?`${d.s.startTime}–${d.s.endTime}`:"หยุด"}</td>
                  <td style={{...mono,color:d.lateMins?"var(--yellow)":"var(--tx)"}}>{d.in?ft(d.in):"—"}</td>
                  <td style={{...mono,color:d.earlyMins?"var(--orange)":"var(--tx)"}}>{d.out?ft(d.out):"—"}</td>
                  <td style={mono}>{d.bStart?`${ft(d.bStart)}–${d.bEnd?ft(d.bEnd):"…"}`:"—"}{d.breakMins!=null&&<span style={{color:d.overBreak?"var(--red)":"var(--tx3)",marginLeft:6}}>({d.breakMins}น.)</span>}</td>
                  <td style={{...num,...mono,fontWeight:700}}>{hmz(d.workMins)}</td>
                  <td style={{...num,...mono,color:d.lateMins?"var(--yellow)":"var(--tx3)"}}>{d.lateMins?`${d.lateMins}น.`:"—"}</td>
                  <td style={{...num,...mono,color:d.earlyMins?"var(--orange)":"var(--tx3)"}}>{d.earlyMins?`${d.earlyMins}น.`:"—"}</td>
                  <td style={{...num,...mono,color:d.otMins?"var(--orange)":"var(--tx3)"}}>{hmz(d.otMins)}</td>
                  <td><AttPill d={d}/></td>
                </tr>
              );
            })}
            <tr style={{background:"var(--card2)"}}>
              <td colSpan={5} style={{fontWeight:700}}>รวมทั้งเดือน</td>
              <td style={{...num,...mono,fontWeight:800}}>{hm(s.work)}</td>
              <td style={{...num,...mono}}>{s.late?`${s.late}น.`:"—"}</td>
              <td style={{...num,...mono}}>{s.early?`${s.early}น.`:"—"}</td>
              <td style={{...num,...mono,fontWeight:700,color:s.ot?"var(--orange)":"var(--tx3)"}}>{hmz(s.ot)}</td>
              <td style={{fontSize:12,color:"var(--tx2)"}}>{s.hol?`วันหยุด ${hm(s.hol)}`:""}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── ปฏิทินของฉัน — กะงาน + การเข้างาน + วันลา รายเดือน ───────────────────────
const CAL_KIND_LBL = { work:"มาทำงาน", late:"มาสาย", early:"ออกก่อน", working:"กำลังทำงาน", incomplete:"ลืมเช็คเอาท์",
  holidayWork:"ทำงานวันหยุด", leave:"ลา", leavePending:"รออนุมัติ", absent:"ขาดงาน", off:"วันหยุด", notyet:"ยังไม่เข้า", future:"" };

// ตั้งกะของวันที่เลือก (พนักงานตั้งเองได้ตั้งแต่พรุ่งนี้เป็นต้นไป)
function ShiftPicker({ me, date, gSch, onReloadShifts, showToast, admin=false }){
  const base = getScheduleForDate(date, {...me, id:undefined}, gSch);   // ตารางปกติ (ไม่รวมกะที่ตั้งเอง)
  const ov   = getShiftOverride(date, me.id);
  const cur  = getScheduleForDate(date, me, gSch);
  const [busy,setBusy]     = useState(false);
  const [custom,setCustom] = useState(false);
  const [st,setSt] = useState(cur?.startTime || base?.startTime || gSch?.startTime || "08:00");
  const [en,setEn] = useState(cur?.endTime   || base?.endTime   || gSch?.endTime   || "18:00");

  // กะที่ใช้บ่อย = กะจากตารางประจำสัปดาห์ของตัวเอง + ตารางกลาง
  const presets = [];
  const addP = (a,b) => { if(a&&b&&!presets.some(p=>p[0]===a&&p[1]===b)) presets.push([a,b]); };
  if (me.weekSchedule && typeof me.weekSchedule==="object") Object.values(me.weekSchedule).forEach(d=>d&&addP(d.s,d.e));
  addP(gSch?.startTime, gSch?.endTime);
  presets.sort((a,b)=>a[0].localeCompare(b[0])||a[1].localeCompare(b[1]));

  const save = async (kind, a="", b="") => {
    if (busy) return;
    if (kind==="work" && timeToMins(b) <= timeToMins(a)) return showToast(false,"เวลาเลิกงานต้องหลังเวลาเข้างาน");
    // ถ้าเลือกตรงกับตารางปกติ → ลบกะที่ตั้งเองออก (กลับเป็นปกติ)
    let type = kind;
    if (kind==="off"  && !base) type = "default";
    if (kind==="work" && base && base.startTime===a && base.endTime===b) type = "default";
    if (type==="default" && !ov) { setCustom(false); return; }
    setBusy(true);
    const r = await call("saveShift",{empId:me.id,date,type,startTime:type==="work"?a:"",endTime:type==="work"?b:"",note:admin?"แอดมินตั้ง":"ตั้งเอง"});
    if (r.success) { await onReloadShifts?.(); setCustom(false); showToast(true, type==="off"?"🗓 ตั้งเป็นวันหยุดแล้ว":type==="default"?"กลับเป็นตารางปกติแล้ว":`✅ ตั้งกะ ${a}–${b} แล้ว`); }
    else showToast(false, r.message||"บันทึกไม่สำเร็จ");
    setBusy(false);
  };

  const isCur = (a,b) => cur && cur.startTime===a && cur.endTime===b;
  const chip = on => ({minHeight:40,padding:"0 12px",borderRadius:12,fontSize:13,fontWeight:600,fontFamily:"'JetBrains Mono',monospace",
    background:on?"var(--acc)":"var(--card2)",color:on?"#fff":"var(--tx)",border:`1px solid ${on?"var(--acc)":"var(--br2)"}`});

  return(
    <div style={{marginTop:14,paddingTop:14,borderTop:"1px solid var(--br)"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",marginBottom:8}}>
        <div style={{fontSize:13,fontWeight:700}}>{admin?"ตั้งกะวันนี้ (แอดมิน)":"ตั้งกะวันนี้"}</div>
        <div style={{fontSize:11,color:"var(--tx3)"}}>{ov?"ตั้งเองแล้ว":"ตามตารางปกติ"}{base?` · ปกติ ${base.startTime}–${base.endTime}`:" · ปกติเป็นวันหยุด"}</div>
      </div>
      <div style={{display:"flex",flexWrap:"wrap",gap:6,opacity:busy?.6:1}}>
        {presets.map(([a,b])=><button key={a+b} disabled={busy} onClick={()=>save("work",a,b)} style={chip(isCur(a,b))}>{a}–{b}</button>)}
        <button disabled={busy} onClick={()=>save("off")} style={{...chip(!cur),fontFamily:"inherit"}}>🌴 วันหยุด</button>
        <button disabled={busy} onClick={()=>setCustom(v=>!v)} style={{...chip(custom),fontFamily:"inherit",background:custom?"var(--accBg)":"var(--card2)",color:"var(--acc)",borderColor:"var(--acc)"}}>✎ กำหนดเวลาเอง</button>
      </div>
      {custom && (
        <div className="fade" style={{display:"flex",gap:6,alignItems:"center",marginTop:8}}>
          <input type="time" value={st} onChange={e=>setSt(e.target.value)} style={{padding:"9px 10px"}} aria-label="เวลาเข้างาน"/>
          <span style={{color:"var(--tx3)"}}>–</span>
          <input type="time" value={en} onChange={e=>setEn(e.target.value)} style={{padding:"9px 10px"}} aria-label="เวลาเลิกงาน"/>
          <button disabled={busy||!st||!en} onClick={()=>save("work",st,en)} style={{flexShrink:0,minHeight:44,padding:"0 16px",background:"var(--acc)",color:"#fff",fontWeight:700,borderRadius:12}}>บันทึก</button>
        </div>
      )}
      {ov && <button disabled={busy} onClick={()=>save("default")} style={{marginTop:8,background:"none",color:"var(--tx2)",fontSize:12,padding:"4px 0",textDecoration:"underline"}}>↺ กลับเป็นตารางปกติ</button>}
    </div>
  );
}

function MyCalendar({ me, records, gSch, onReloadShifts, showToast, admin=false }){
  const [month,setMonth] = useState(today().slice(0,7));
  const [sel,setSel]     = useState(today());
  const moveMonth = n => { const [y,m]=month.split("-").map(Number); const d=new Date(y,m-1+n,1); const ym=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`; setMonth(ym); setSel(ym===today().slice(0,7)?today():`${ym}-01`); };
  const goToday = () => { setMonth(today().slice(0,7)); setSel(today()); };

  const dates = monthDates(month);
  const days  = dates.map(d=>attDay(d,me,records[d]?.[me.id],gSch));
  const byDate = Object.fromEntries(days.map(d=>[d.date,d]));
  const s = attSum(days);
  const lead = new Date(dates[0]+"T12:00:00").getDay();       // ช่องว่างก่อนวันที่ 1
  const cells = [...Array(lead).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const t = today();
  const selDay = byDate[sel];
  const shiftOv = d => getShiftOverride(d, me.id);
  const ws = me.weekSchedule && typeof me.weekSchedule==="object" && Object.keys(me.weekSchedule).length>0 ? me.weekSchedule : null;

  const navBtn = {width:40,height:40,borderRadius:12,background:"var(--card2)",border:"1px solid var(--br)",color:"var(--tx)",fontSize:18,display:"flex",alignItems:"center",justifyContent:"center",padding:0};
  const legend = [["work","มาทำงาน"],["late","สาย"],["early","ออกก่อน"],["leave","ลา"],["absent","ขาด"],["off","หยุด"]];

  return(
    <div className="fade">
      {/* Month header + grid */}
      <div className="card" style={{padding:"16px 14px 14px",marginBottom:12}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,marginBottom:14}}>
          <button onClick={()=>moveMonth(-1)} style={navBtn} aria-label="เดือนก่อนหน้า">‹</button>
          <div style={{textAlign:"center"}}>
            <div style={{fontSize:18,fontWeight:700,lineHeight:1.2}}>{fmtMonthTH(month)}</div>
            {month!==t.slice(0,7)
              ? <button onClick={goToday} style={{background:"none",color:"var(--acc)",fontSize:12,fontWeight:600,padding:"2px 6px",marginTop:2}}>กลับไปวันนี้</button>
              : <div style={{fontSize:12,color:"var(--tx3)",marginTop:2}}>{admin?"กดวันที่เพื่อตั้งกะ":`ปฏิทินของ ${me.name}`}</div>}
          </div>
          <button onClick={()=>moveMonth(1)} style={navBtn} aria-label="เดือนถัดไป">›</button>
        </div>

        <div style={{display:"grid",gridTemplateColumns:"repeat(7,minmax(0,1fr))",gap:4,marginBottom:4}}>
          {DAYS_TH.map((d,i)=><div key={d} style={{textAlign:"center",fontSize:11,fontWeight:700,color:i===0||i===6?"var(--red)":"var(--tx3)",padding:"2px 0"}}>{d}</div>)}
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(7,minmax(0,1fr))",gap:4}}>
          {cells.map((d,i)=>{
            if(!d) return <div key={"e"+i}/>;
            const k = ATT_KIND[d.kind] || ATT_KIND.future;
            const isT = d.date===t, isSel = d.date===sel;
            const past = d.kind!=="future" && d.kind!=="notyet";
            const ov = shiftOv(d.date);
            const colored = past && d.kind!=="off";
            return(
              <button key={d.date} onClick={()=>setSel(d.date)} aria-label={`${d.date} ${d.label||""}`} aria-pressed={isSel}
                style={{position:"relative",aspectRatio:"1 / 1.15",minHeight:52,padding:"5px 2px 4px",borderRadius:12,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"space-between",
                  background:isSel?"var(--hdrBg)":colored?k.bg:d.s?"var(--card2)":"transparent",
                  color:isSel?"#fff":d.s?"var(--tx)":"var(--tx3)",
                  border:isT&&!isSel?"2px solid var(--acc)":"1px solid "+(d.s||isSel?"transparent":"var(--br)"),
                  boxShadow:isSel?"0 6px 14px rgba(0,0,0,.18)":"none",transform:"none"}}>
                <span style={{fontSize:15,fontWeight:isT||isSel?800:600,lineHeight:1}}>{+d.date.slice(8)}</span>
                <span className="mono" style={{fontSize:9,lineHeight:1.1,opacity:isSel?.9:.75,whiteSpace:"nowrap"}}>
                  {d.s ? `${d.s.startTime.slice(0,2)}–${d.s.endTime.slice(0,2)}` : "หยุด"}
                </span>
                <span style={{height:6,display:"flex",gap:3,alignItems:"center"}}>
                  {colored && <span style={{width:6,height:6,borderRadius:"50%",background:isSel?"#fff":k.c}}/>}
                  {ov && <span style={{width:6,height:6,borderRadius:2,background:isSel?"#fff":"var(--purple)",transform:"rotate(45deg)"}}/>}
                </span>
              </button>
            );
          })}
        </div>

        <div style={{display:"flex",flexWrap:"wrap",gap:"6px 12px",marginTop:12,fontSize:11,color:"var(--tx2)"}}>
          {legend.map(([kk,l])=><span key={kk} style={{display:"inline-flex",alignItems:"center",gap:5}}><span style={{width:8,height:8,borderRadius:"50%",background:kk==="off"?"var(--br2)":ATT_KIND[kk].c}}/>{l}</span>)}
          <span style={{display:"inline-flex",alignItems:"center",gap:5}}><span style={{width:7,height:7,borderRadius:2,background:"var(--purple)",transform:"rotate(45deg)"}}/>สลับกะ</span>
        </div>
      </div>

      {/* Selected day detail */}
      {selDay && (()=>{
        const d = selDay, k = ATT_KIND[d.kind] || ATT_KIND.future;
        const ov = shiftOv(d.date);
        const rec = records[d.date]?.[me.id];
        const cell = (lb,v,c) => (
          <div style={{background:"var(--card2)",borderRadius:12,padding:"10px 8px",textAlign:"center"}}>
            <div style={{fontSize:11,color:"var(--tx2)"}}>{lb}</div>
            <div className="mono" style={{fontSize:16,fontWeight:700,color:c||"var(--tx)",marginTop:2}}>{v}</div>
          </div>
        );
        return(
          <div className="card fade" key={d.date} style={{padding:16,marginBottom:12}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8,marginBottom:12}}>
              <div>
                <div style={{fontSize:16,fontWeight:700}}>{new Date(d.date+"T12:00:00").toLocaleDateString("th-TH",{weekday:"long",day:"numeric",month:"long"})}</div>
                <div style={{fontSize:13,color:"var(--tx2)",marginTop:2}}>
                  {d.s ? <>กะ <span className="mono">{d.s.startTime}–{d.s.endTime}</span></> : "วันหยุด"}
                  {ov && <span style={{color:"var(--purple)",fontWeight:600}}> · {ov.type==="off"?"สลับเป็นวันหยุด":"สลับมาทำงาน"}{ov.note?` (${ov.note})`:""}</span>}
                </div>
              </div>
              {d.label && <span className="pill" style={{color:k.c,background:k.bg,flexShrink:0}}>{d.label}</span>}
            </div>
            {(d.in || d.kind==="working") ? (
              <>
                <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:6}}>
                  {cell("เข้างาน", d.in?ft(d.in):"—", d.lateMins?"var(--yellow)":null)}
                  {cell("เริ่มพัก", d.bStart?ft(d.bStart):"—")}
                  {cell("เลิกพัก", d.bEnd?ft(d.bEnd):"—")}
                  {cell("ออกงาน", d.out?ft(d.out):"—", d.earlyMins?"var(--orange)":null)}
                </div>
                <div style={{display:"flex",flexWrap:"wrap",gap:6,marginTop:10}}>
                  {d.workMins>0 && <span className="pill" style={{background:"var(--accBg)",color:"var(--acc)"}}>⏱ ทำงาน {hm(d.workMins)} ชม.</span>}
                  {d.breakMins!=null && <span className="pill" style={{background:d.overBreak?"var(--redBg)":"var(--card2)",color:d.overBreak?"var(--red)":"var(--tx2)"}}>☕ พัก {d.breakMins} น.</span>}
                  {d.lateMins>0 && <span className="pill" style={{background:"var(--yellowBg)",color:"var(--yellow)"}}>สาย {d.lateMins} น.</span>}
                  {d.earlyMins>0 && <span className="pill" style={{background:"var(--orangeBg)",color:"var(--orange)"}}>ออกก่อน {d.earlyMins} น.</span>}
                  {d.otMins>0 && <span className="pill" style={{background:"var(--orangeBg)",color:"var(--orange)"}}>🔥 OT {hm(d.otMins)}</span>}
                </div>
              </>
            ) : (
              <div style={{fontSize:13,color:"var(--tx2)",background:"var(--card2)",borderRadius:12,padding:"12px 14px"}}>
                {d.kind==="leave"||d.kind==="leavePending" ? <>📋 {d.label}{rec?.leaveReason?<div style={{marginTop:4,color:"var(--tx3)"}}>เหตุผล: {rec.leaveReason}</div>:null}</>
                 : d.kind==="off" ? "🌴 วันหยุด พักผ่อนให้เต็มที่"
                 : d.kind==="absent" ? "ไม่มีบันทึกเข้างานวันนี้"
                 : d.kind==="notyet" ? "ยังไม่ได้เช็คอินวันนี้"
                 : "ยังไม่ถึงวัน"}
              </div>
            )}
            {(admin || d.date > t) && <ShiftPicker key={d.date} me={me} date={d.date} gSch={gSch} onReloadShifts={onReloadShifts} showToast={showToast} admin={admin}/>}
            {!admin && d.date <= t && <div style={{fontSize:11,color:"var(--tx3)",marginTop:10}}>ตั้งกะเองได้ตั้งแต่วันพรุ่งนี้เป็นต้นไป · วันที่ผ่านมาแล้วติดต่อแอดมิน</div>}
          </div>
        );
      })()}

      {/* Month summary */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:6,marginBottom:12}}>
        {[["มาทำงาน",`${s.present}`,"วัน","var(--acc)"],["ชม.ทำงาน",hm(s.work),"ชม.","var(--tx)"],["มาสาย",`${s.lateN}`,"ครั้ง",s.lateN?"var(--yellow)":"var(--tx3)"],["ลา",`${s.leave}`,"วัน",s.leave?"var(--purple)":"var(--tx3)"]].map(([l,v,u,c])=>(
          <div key={l} className="card" style={{padding:"10px 6px",textAlign:"center"}}>
            <div style={{fontSize:11,color:"var(--tx2)"}}>{l}</div>
            <div className="mono" style={{fontSize:17,fontWeight:700,color:c,lineHeight:1.3}}>{v}</div>
            <div style={{fontSize:10,color:"var(--tx3)"}}>{u}</div>
          </div>
        ))}
      </div>

      {/* Weekly pattern */}
      {!admin && <div className="card" style={{padding:16,marginBottom:12}}>
        <div className="sec" style={{marginBottom:10}}>ตารางงานประจำสัปดาห์</div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(7,minmax(0,1fr))",gap:4}}>
          {DAYS_TH.map((dn,i)=>{
            let st=null,en=null;
            if (ws) { const dc=ws[String(i)]; if(dc){st=dc.s;en=dc.e;} }
            else { const wd=(me.workDays||gSch?.workDays||"1,2,3,4,5").split(",").map(Number); if(wd.includes(i)){st=me.workStart||gSch?.startTime||"08:30";en=me.workEnd||gSch?.endTime||"17:30";} }
            const todayDow = new Date(t+"T12:00:00").getDay();
            return(
              <div key={i} style={{textAlign:"center",padding:"8px 2px",borderRadius:12,background:st?"var(--accBg)":"var(--card2)",border:i===todayDow?"1.5px solid var(--acc)":"1px solid transparent"}}>
                <div style={{fontSize:11,fontWeight:700,color:st?"var(--acc)":"var(--tx3)"}}>{dn}</div>
                {st ? <div className="mono" style={{fontSize:10,lineHeight:1.35,marginTop:3,color:"var(--tx)"}}>{st}<br/>{en}</div>
                    : <div style={{fontSize:10,marginTop:3,color:"var(--tx3)"}}>หยุด</div>}
              </div>
            );
          })}
        </div>
        <div style={{fontSize:11,color:"var(--tx3)",marginTop:10}}>⏱ ผ่อนผันสาย {me.graceMins??gSch?.graceMins??15} น. · ☕ พักได้ {gSch?.breakLimitMins??60} น./วัน · 📋 ลาได้ {me.maxLeaveDays??gSch?.maxLeaveDays??10} วัน/ปี</div>
      </div>}
    </div>
  );
}

function AdminPanel({user,employees,records,shifts,location,gSch,clinic,onReloadAll,onReloadRec,onLogout,showToast}){
  const[tab,setTab]=useState("overview");
  const[date,setDate]=useState(today());
  const[search,setSearch]=useState("");
  const[selEmp,setSelEmp]=useState(null);
  const[busy,setBusy]=useState(false);
  const[newEmp,setNewEmp]=useState({id:"",name:"",pin:"",position:"",department:"",salary:"",email:"",phone:"",startDate:"",role:"employee"});
  const[lf,setLf]=useState({name:"",lat:"",lng:"",radius:200});
  const[sf,setSf]=useState({startTime:"08:30",endTime:"17:30",graceMins:15,workDays:"1,2,3,4,5",maxLeaveDays:10,breakLimitMins:60});
  const[cf,setCf]=useState({name:"คลินิคท่านาสัตวแพทย์",address:"",phone:""});

  useEffect(()=>{ if(location)setLf({name:location.name||"",lat:location.lat||"",lng:location.lng||"",radius:location.radius||200}); },[location]);
  useEffect(()=>{ if(gSch)setSf({startTime:gSch.startTime||"08:30",endTime:gSch.endTime||"17:30",graceMins:gSch.graceMins??15,workDays:gSch.workDays||"1,2,3,4,5",maxLeaveDays:gSch.maxLeaveDays??10,breakLimitMins:gSch.breakLimitMins??60}); },[gSch]);
  useEffect(()=>{ if(clinic)setCf({name:clinic.name||"",address:clinic.address||"",phone:clinic.phone||""}); },[clinic]);

  const save=async(key,data)=>{ setBusy(true);const r=await call("saveConfig",{configKey:key,data:JSON.stringify(data)});r.success?(await onReloadAll(),showToast(true,"บันทึกสำเร็จ")):showToast(false,r.message);setBusy(false); };
  const doDeleteRecord=async(date,empId)=>{
    setBusy(true);
    const r=await call("deleteRecord",{date,empId});
    r.success?(await onReloadRec(),showToast(true,"ลบบันทึกแล้ว")):showToast(false,r.message);
    setBusy(false);
  };
  const [showAdd,setShowAdd]=useState(false);
  const addEmp=async()=>{
    if(!newEmp.id||!newEmp.name||!newEmp.pin)return showToast(false,"กรอก รหัส/ชื่อ/PIN ให้ครบ");
    if(employees.find(e=>e.id===newEmp.id.toUpperCase()))return showToast(false,"รหัสนี้มีอยู่แล้ว");
    setBusy(true);
    const r=await call("addEmployee",{...newEmp,id:newEmp.id.toUpperCase()});
    r.success?(await onReloadAll(),showToast(true,`เพิ่ม ${newEmp.name} สำเร็จ`),setShowAdd(false),setNewEmp({id:"",name:"",pin:"",position:"",department:"",salary:"",email:"",phone:"",startDate:"",role:"employee"})):showToast(false,r.message);
    setBusy(false);
  };
  const updateEmp=async(fields)=>{ setBusy(true);const r=await call("updateEmployee",fields);r.success?(await onReloadAll(),showToast(true,"อัปเดตสำเร็จ"),setSelEmp(null)):showToast(false,r.message);setBusy(false); };
  const delEmp=async id=>{ if(id===user.id||!window.confirm(`ลบ ${id}?`))return;setBusy(true);const r=await call("deleteEmployee",{id});r.success?(await onReloadAll(),showToast(true,"ลบแล้ว")):showToast(false,r.message);setBusy(false); };
  const doDedup=async()=>{ setBusy(true);const r=await call("deduplicateRecords");r.success?(await onReloadRec(),showToast(true,`ล้างข้อมูลซ้ำ ${r.deleted} แถว`)):showToast(false,r.message);setBusy(false); };
  const doApproveLeave=async(date,empId,action)=>{ setBusy(true);const r=await call(action,{date,empId,approvedBy:user.id});r.success?(await onReloadRec(),showToast(true,action==="approveLeave"?"✓ อนุมัติแล้ว":"✗ ปฏิเสธแล้ว")):showToast(false,r.message);setBusy(false); };
  const doDeleteLeave=async(date,empId,empName)=>{
    if(!window.confirm(`ลบใบลาของ ${empName} วันที่ ${date}? (ข้อมูลเช็คอิน/เอาท์จะยังคงอยู่)`)) return;
    setBusy(true);
    const r=await call("cancelLeave",{date,empId});
    r.success?(await onReloadRec(),showToast(true,"ลบใบลาแล้ว")):showToast(false,r.message||"ผิดพลาด");
    setBusy(false);
  };
  const exportAll=()=>{
    const rows=[["วันที่","รหัส","ชื่อ","แผนก/ตำแหน่ง","เข้างาน","ออกงาน","พัก(น.)","รวม(ชม.)","OT(ชม.)","สถานะงาน","ประเภทลา","สถานะใบลา","เหตุผลการลา","ตารางงานวันนั้น","สลับวันหยุด","หมายเหตุสลับ"]];
    Object.entries(records).sort((a,b)=>b[0].localeCompare(a[0])).forEach(([d,day])=>{
      Object.entries(day).forEach(([eid,r])=>{
        const emp=employees.find(x=>x.id===eid);
        const s2=getScheduleForDate(d,emp,gSch);
        const st=STATUS(r,s2);
        const otRes=calcOT(r.checkIn,r.checkOut,r.breakStart,r.breakEnd,s2);
        const bm=dm(r.breakStart,r.breakEnd);
        const shiftOv=shifts.find(s=>s.empId===eid&&s.date===d);
        let shiftLabel="",shiftNote="";
        if(shiftOv){
          const dow=new Date(d+"T12:00:00").getDay();
          const ws=emp?.weekSchedule;
          const isDefWork=ws?ws[String(dow)]!==null&&ws[String(dow)]!==undefined:((gSch?.workDays||"1,2,3,4,5").split(",").map(Number).includes(dow));
          if(shiftOv.type==="off"&&isDefWork){shiftLabel="🔴 สลับหยุด";shiftNote=shiftOv.note||"";}
          else if(shiftOv.type==="work"&&!isDefWork){shiftLabel="🔄 สลับมาทำงาน";shiftNote=shiftOv.note||"";}
        }
        const schedLabel=s2?`${s2.startTime}-${s2.endTime}`:"หยุด";
        rows.push([d,eid,emp?.name||"—",[emp?.position,emp?.department].filter(Boolean).join("/"),ft(r.checkIn),ft(r.checkOut),bm!=null?bm:"",otRes?hm(otRes.gross):"",otRes?.isOT?hm(otRes.ot):"",st.l,r.leaveType?(LEAVE_TH[r.leaveType]||r.leaveType):"",r.leaveType?({pending:"รออนุมัติ",approved:"อนุมัติ",rejected:"ไม่อนุมัติ"}[r.leaveStatus]||r.leaveStatus||""):"",r.leaveType?(r.leaveReason||""):"",schedLabel,shiftLabel,shiftNote]);
      });
    });
    const dl=v=>{ const t=String(v??""); return /[",\r\n]/.test(t)?`"${t.replace(/"/g,'""')}"`:t; };
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["﻿"+rows.map(r=>r.map(dl).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8;"}));a.download=`att_all_${today()}.csv`;a.click();
  };

  const exportShifts=()=>{
    const rows=[["สัปดาห์","วันที่","รหัส","ชื่อ","ตำแหน่ง","ประเภท","ตารางปกติ","เวลาเข้า","เวลาออก","หมายเหตุ"]];
    [...shifts].sort((a,b)=>a.date.localeCompare(b.date)).forEach(s=>{
      const emp=employees.find(e=>e.id===s.empId);
      const typeLabel=s.type==="off"?"🔴 หยุดแทน":s.type==="work"?"🔄 มาทำงาน":"รีเซ็ต";
      const dow=new Date(s.date+"T12:00:00").getDay();
      const ws=emp?.weekSchedule;
      const isDefWork=ws?ws[String(dow)]!==null&&ws[String(dow)]!==undefined:((gSch?.workDays||"1,2,3,4,5").split(",").map(Number).includes(dow));
      const defLabel=isDefWork?"ทำงาน":"หยุด";
      rows.push([s.week,s.date,s.empId,emp?.name||"—",emp?.position||"",typeLabel,defLabel,s.startTime||"",s.endTime||"",s.note||""]);
    });
    const dl=v=>String(v).includes(",")?`"${v}"`:v;
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["﻿"+rows.map(r=>r.map(dl).join(",")).join("\n")],{type:"text/csv;charset=utf-8;"}));a.download=`shifts_${today()}.csv`;a.click();
  };;

  const staff  = employees.filter(e=>e.role!=="admin");
  const dayRecs= records[date]||{};
  const filtered=staff.filter(e=>!search||e.name.includes(search)||e.id.includes(search.toUpperCase())||e.department?.includes(search)||e.position?.includes(search));
  const mo=today().slice(0,7);
  const moAll=Object.entries(records).filter(([d])=>d.startsWith(mo)).flatMap(([,d])=>Object.values(d));
  const statHrs=moAll.reduce((s,r)=>s+(dm(r.checkIn,r.checkOut)||0),0);
  const statOT=Object.entries(records).filter(([d])=>d.startsWith(mo)).flatMap(([,day])=>Object.entries(day)).reduce((acc,[eid,r])=>{ const emp=employees.find(e=>e.id===eid);const s2=getScheduleForDate(Object.keys(records).find(d=>records[d]?.[eid]===r)||today(),emp,gSch);const res=calcOT(r.checkIn,r.checkOut,r.breakStart,r.breakEnd,s2);return acc+(res?.ot||0); },0);
  const onBreakCount = staff.filter(e=>{ const r=records[today()]?.[e.id]; return r?.breakStart&&!r?.breakEnd&&!r?.checkOut; }).length;
  const pendingLeaves=Object.entries(records).flatMap(([date,day])=>Object.entries(day).filter(([,r])=>r.leaveType&&r.leaveStatus==="pending").map(([empId,r])=>({date,empId,emp:employees.find(e=>e.id===empId),...r})));

  return(
    <div style={{maxWidth:960,margin:"0 auto",padding:"12px 12px 80px"}}>
      {/* Header */}
      <div className="card2" style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"12px 16px",marginBottom:14,flexWrap:"wrap",gap:10}}>
        <div><div style={{fontSize:17,fontWeight:800,color:"var(--tx)"}}>⚙ Admin Panel</div><div style={{fontSize:11,color:"var(--tx2)"}}>{clinic?.name||"คลินิคท่านาสัตวแพทย์"} · {user.name}</div></div>
        <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>
          <button onClick={doDedup} disabled={busy} style={{background:"var(--yellowBg)",color:"var(--yellow)",border:"1px solid var(--yellow)50",padding:"7px 12px",fontSize:11}}>🔧 ล้างข้อมูลซ้ำ</button>
          <button onClick={onReloadAll} style={{background:"var(--card2)",color:"var(--tx2)",border:"1px solid var(--br)",padding:"7px 12px",fontSize:12}}>🔄</button>
          <button onClick={exportAll} style={{background:"var(--accBg)",color:"var(--acc)",border:"1px solid var(--acc)50",padding:"7px 14px",fontSize:12,fontWeight:700}}>⬇ CSV ทั้งหมด</button>
          <button onClick={onLogout} style={{background:"var(--card2)",color:"var(--tx2)",border:"1px solid var(--br)",padding:"7px 12px",fontSize:12}}>ออก</button>
        </div>
      </div>

      {/* Config chips */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:8,marginBottom:12}}>
        {[{ok:!!(location?.lat&&location?.lng),lb:"📍 พิกัด",detail:location?.lat?`${location.name||""} r=${location.radius}ม.`:"ยังไม่ได้ตั้งค่า",go:"location"},{ok:!!gSch?.startTime,lb:"🕐 ตารางงาน",detail:gSch?.startTime?`${gSch.startTime}–${gSch.endTime}`:"ใช้ค่า default",go:"schedule"},{ok:!!clinic?.name,lb:"🐾 คลินิค",detail:clinic?.name||"ยังไม่ได้ตั้งค่า",go:"clinicinfo"}].map(b=>(
          <div key={b.go} onClick={()=>setTab(b.go)} className="card2" style={{padding:"10px 12px",cursor:"pointer",borderColor:b.ok?"var(--br2)":"var(--yellow)60",background:b.ok?"var(--card2)":"var(--yellowBg)"}}>
            <div style={{display:"flex",alignItems:"center",gap:7,marginBottom:3}}><span style={{width:7,height:7,borderRadius:"50%",background:b.ok?"var(--acc)":"var(--yellow)",display:"inline-block"}}/><span style={{fontSize:12,fontWeight:700,color:"var(--tx)"}}>{b.lb}</span></div>
            <div style={{fontSize:10,color:"var(--tx2)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{b.detail}</div>
          </div>
        ))}
      </div>

      {/* Stats */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(6,1fr)",gap:8,marginBottom:8}}>
        <Stat label="พนักงาน" value={staff.length} color="var(--acc2)"/>
        <Stat label="เข้า/เดือน" value={moAll.filter(r=>r.checkIn&&!r.leaveType).length} color="var(--acc)"/>
        <Stat label="☕ พักอยู่ตอนนี้" value={onBreakCount} color={onBreakCount>0?"var(--yellow)":"var(--tx3)"}/>
        <Stat label="รออนุมัติ" value={pendingLeaves.length} color={pendingLeaves.length>0?"var(--orange)":"var(--tx3)"}/>
        <Stat label="ชม.รวม/เดือน" value={hm(statHrs)} color="var(--yellow)"/>
        <Stat label="🔥 OT รวม/เดือน" value={statOT>0?hm(statOT):"—"} color="var(--orange)"/>
      </div>

      {/* Tabs */}
      <div style={{display:"flex",gap:5,marginBottom:14,overflowX:"auto",paddingBottom:2}}>
        {[["dashboard","📈","Dashboard"],["overview","📊","ภาพรวม"],["timesheet","🧾","รายงานเวลา"],["leaves","📋","ใบลา"+(pendingLeaves.length>0?" ("+pendingLeaves.length+")":"")],["employees","👥","พนักงาน"],["location","📍","พิกัด"],["schedule","🕐","ตารางงาน"],["clinicinfo","🐾","คลินิค"]].map(([k,ic,lb])=>(
          <button key={k} onClick={()=>setTab(k)} style={{flex:"0 0 auto",padding:"8px 12px",background:tab===k?"var(--accBg)":"var(--card2)",color:tab===k?"var(--acc)":"var(--tx2)",border:`1px solid ${tab===k?"var(--acc)":"var(--br)"}`,borderRadius:10,fontSize:12,fontWeight:tab===k?700:400}}>{ic} {lb}</button>
        ))}
      </div>

      {/* DASHBOARD */}
      {tab==="dashboard"&&<Dashboard employees={employees} records={records} gSch={gSch}/>}

      {/* TIMESHEET — รายงานเวลาทำงานสำหรับเงินเดือน */}
      {tab==="timesheet"&&<TimesheetReport employees={employees} records={records} gSch={gSch}/>}

      {/* OVERVIEW */}
      {tab==="overview"&&(
        <div className="fade">
          {/* 🔔 On-break alert */}
          {(()=>{
            const onBreakList = staff.filter(e=>{
              const r=dayRecs[e.id];
              return r?.breakStart && !r?.breakEnd && !r?.checkOut;
            });
            if(onBreakList.length===0) return null;
            return(
              <div className="card2" style={{padding:"11px 16px",marginBottom:12,borderColor:"var(--yellow)60",background:"var(--yellowBg)",display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
                <span style={{fontSize:16,animation:"pulse 2s infinite"}}>☕</span>
                <div style={{flex:1}}>
                  <div style={{fontSize:12,fontWeight:700,color:"var(--yellow)",marginBottom:4}}>กำลังพักอยู่ {onBreakList.length} คน</div>
                  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                    {onBreakList.map(e=>{
                      const r=dayRecs[e.id];
                      const liveMins=dm(r?.breakStart,new Date().toISOString());
                      const limit=getScheduleForDate(date,e,gSch)?.breakLimitMins??60;
                      const over=liveMins!=null&&liveMins>limit;
                      return(
                        <span key={e.id} className="pill" style={{background:over?"var(--redBg)":"rgba(255,255,255,.15)",color:over?"var(--red)":"var(--yellow)",border:`1px solid ${over?"var(--red)":"var(--yellow)"}40`,fontSize:11}}>
                          <AvT v={e.avatar} name={e.name}/> {e.name} {liveMins!=null?hm(liveMins):"..."}{over?" ⚠":""}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}
          <div style={{display:"flex",gap:8,marginBottom:12,flexWrap:"wrap",alignItems:"center"}}>
            <input type="date" value={date} onChange={e=>setDate(e.target.value)} style={{width:160}}/>
            <input placeholder="ค้นหา..." value={search} onChange={e=>setSearch(e.target.value)} style={{flex:1,minWidth:100}}/>
            <span style={{fontSize:12,color:"var(--tx2)",whiteSpace:"nowrap"}}>{Object.keys(dayRecs).length}/{staff.length}</span>
          </div>
          <div className="card" style={{overflow:"hidden"}}>
            <table>
              <thead><tr><th>พนักงาน</th><th>เข้า</th><th>ออก</th><th>พัก</th><th>รวม</th><th>OT</th><th>สถานะ</th><th></th></tr></thead>
              <tbody>{filtered.map(e=>{
                const r=dayRecs[e.id];
                const s2=getScheduleForDate(date,e,gSch);
                const st=STATUS(r,s2);
                const bm=dm(r?.breakStart,r?.breakEnd);
                const otRes2=calcOT(r?.checkIn,r?.checkOut,r?.breakStart,r?.breakEnd,s2);
                const bs=breakStatus(bm,s2?.breakLimitMins);
                const isOnBreak = r?.breakStart && !r?.breakEnd && !r?.checkOut;
                return(
                <tr key={e.id} onClick={()=>setSelEmp(e)} style={{cursor:"pointer",background:isOnBreak?"var(--yellowBg)":"transparent"}}>
                  <td>
                    <div style={{display:"flex",alignItems:"center",gap:8}}>
                      <span style={{fontSize:18}}><AvT v={e.avatar} name={e.name}/></span>
                      <div>
                        <div style={{display:"flex",alignItems:"center",gap:6}}>
                          <div style={{fontWeight:600,fontSize:13,color:"var(--tx)"}}>{e.name}</div>
                          {isOnBreak&&<span style={{fontSize:10,background:"var(--yellowBg)",color:"var(--yellow)",border:"1px solid var(--yellow)40",borderRadius:20,padding:"1px 7px",animation:"pulse 2s infinite"}}>☕ พักอยู่</span>}
                        </div>
                        <div style={{fontSize:10,color:"var(--tx3)"}}>{e.id}</div>
                      </div>
                    </div>
                  </td>
                  <td className="mono" style={{color:r?.checkIn?"var(--acc)":"var(--tx3)",fontSize:12}}>{ft(r?.checkIn)}</td>
                  <td className="mono" style={{color:r?.checkOut?"var(--red)":"var(--tx3)",fontSize:12}}>{ft(r?.checkOut)}</td>
                  <td style={{fontSize:11}}>
                    {bs?<span className="pill" style={{background:bs.bg,color:bs.c,fontSize:9}}>☕ {bs.l}</span>:<span style={{color:"var(--tx3)"}}>—</span>}
                  </td>
                  <td className="mono" style={{color:"var(--acc2)",fontSize:12}}>{otRes2?hm(otRes2.gross):"—"}</td>
                  <td>
                    {otRes2?.isOT
                      ?<span className="pill" style={{background:"var(--orangeBg)",color:"var(--orange)",border:"1px solid var(--orange)40",fontSize:9,fontWeight:700}}>🔥 OT {hm(otRes2.ot)}</span>
                      :<span style={{color:"var(--tx3)",fontSize:11}}>—</span>
                    }
                  </td>
                  <td>{!st.isOff&&<span className="pill" style={{background:st.bg,color:st.c,fontSize:9}}>{st.l}</span>}{st.isOff&&<span style={{fontSize:10,color:"var(--tx3)"}}>วันหยุด</span>}</td>
                  <td onClick={ev=>{ev.stopPropagation();if(r&&window.confirm(`ลบบันทึกวันที่ ${date} ของ ${e.name}?`)) doDeleteRecord(date,e.id);}} style={{width:40}}>{r&&<button style={{background:"var(--redBg)",color:"var(--red)",border:"none",padding:"3px 8px",fontSize:11,borderRadius:7}}>ลบ</button>}</td>
                </tr>
              );})}</tbody>
            </table>
          </div>
        </div>
      )}

      {/* LEAVE APPROVAL */}
      {tab==="leaves"&&(
        <div className="fade">
          {pendingLeaves.length>0&&(
            <div className="card2" style={{padding:"12px 16px",marginBottom:14,borderColor:"var(--yellow)50",background:"var(--yellowBg)"}}>
              <div style={{fontSize:12,fontWeight:700,color:"var(--yellow)",marginBottom:10}}>⏳ รออนุมัติ {pendingLeaves.length} รายการ</div>
              <div style={{display:"grid",gap:10}}>
                {pendingLeaves.map((lv,i)=>(
                  <div key={i} style={{background:"var(--card)",border:"1px solid var(--br)",borderRadius:10,padding:"12px 14px",display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:8}}>
                    <div>
                      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4}}>
                        <span style={{fontSize:20}}><AvT v={lv.emp?.avatar} name={lv.emp?.name}/></span>
                        <div><div style={{fontSize:13,fontWeight:700,color:"var(--tx)"}}>{lv.emp?.name||lv.empId}</div><div style={{fontSize:11,color:"var(--tx2)"}}>{lv.emp?.position||""}</div></div>
                      </div>
                      <div style={{fontSize:12,color:"var(--tx2)"}}>
                        <span className="pill" style={{background:"var(--purpleBg)",color:"var(--purple)",fontSize:10,marginRight:6}}>{{sick:"🤒 ลาป่วย",personal:"📝 ลากิจ",vacation:"🌴 พักร้อน",holiday:"🎌 นักขัตฤกษ์"}[lv.leaveType]||lv.leaveType}</span>
                        📅 {fd(lv.date)}
                      </div>
                      {lv.leaveReason&&<div style={{fontSize:11,color:"var(--tx3)",marginTop:3}}>เหตุผล: {lv.leaveReason}</div>}
                    </div>
                    <div style={{display:"flex",gap:7}}>
                      <button onClick={()=>doApproveLeave(lv.date,lv.empId,"approveLeave")} disabled={busy} style={{background:"var(--accBg)",color:"var(--acc)",border:"1px solid var(--acc)50",padding:"7px 14px",fontSize:12,fontWeight:700,borderRadius:9}}>✓ อนุมัติ</button>
                      <button onClick={()=>doApproveLeave(lv.date,lv.empId,"rejectLeave")} disabled={busy} style={{background:"var(--redBg)",color:"var(--red)",border:"1px solid var(--red)50",padding:"7px 14px",fontSize:12,fontWeight:700,borderRadius:9}}>✗ ปฏิเสธ</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div style={{fontSize:11,color:"var(--tx2)",marginBottom:10,letterSpacing:1,textTransform:"uppercase"}}>ประวัติใบลาทั้งหมด</div>
          <div className="card" style={{overflow:"hidden"}}>
            {Object.entries(records).flatMap(([d,day])=>Object.entries(day).filter(([,r])=>r.leaveType).map(([eid,r])=>({date:d,empId:eid,...r}))).length===0
              ?<div style={{padding:30,textAlign:"center",color:"var(--tx3)"}}>ยังไม่มีใบลา</div>
              :<table>
                <thead><tr><th>วันที่</th><th>พนักงาน</th><th>ประเภท</th><th>เหตุผล</th><th>สถานะ</th></tr></thead>
                <tbody>
                  {Object.entries(records).flatMap(([d,day])=>Object.entries(day).filter(([,r])=>r.leaveType).map(([eid,r])=>({date:d,empId:eid,...r}))).sort((a,b)=>b.date.localeCompare(a.date)).map((r,i)=>{
                    const emp=employees.find(e=>e.id===r.empId);const ls=r.leaveStatus||"pending";
                    return(<tr key={i}>
                      <td style={{fontSize:11,color:"var(--tx2)"}}>{fd(r.date)}</td>
                      <td><div style={{fontSize:13,fontWeight:500,color:"var(--tx)"}}>{emp?.name||r.empId}</div></td>
                      <td><span className="pill" style={{background:"var(--purpleBg)",color:"var(--purple)",fontSize:9}}>{{sick:"🤒ลาป่วย",personal:"📝ลากิจ",vacation:"🌴พักร้อน",holiday:"🎌นักขัต"}[r.leaveType]||r.leaveType}</span></td>
                      <td style={{fontSize:12,color:"var(--tx2)"}}>{r.leaveReason||"—"}</td>
                      <td>
                        <span className="pill" style={{background:{pending:"var(--yellowBg)",approved:"var(--accBg)",rejected:"var(--redBg)"}[ls],color:{pending:"var(--yellow)",approved:"var(--acc)",rejected:"var(--red)"}[ls],fontSize:9}}>{ls==="pending"?"⏳รอ":ls==="approved"?"✓อนุมัติ":"✗ปฏิเสธ"}</span>
                        <div style={{display:"flex",gap:4,marginTop:4,flexWrap:"wrap"}}>
                          {ls==="pending"&&<>
                            <button onClick={()=>doApproveLeave(r.date,r.empId,"approveLeave")} disabled={busy} style={{background:"var(--accBg)",color:"var(--acc)",border:"none",padding:"2px 8px",fontSize:10,borderRadius:6}}>✓</button>
                            <button onClick={()=>doApproveLeave(r.date,r.empId,"rejectLeave")} disabled={busy} style={{background:"var(--redBg)",color:"var(--red)",border:"none",padding:"2px 8px",fontSize:10,borderRadius:6}}>✗</button>
                          </>}
                          <button onClick={()=>doDeleteLeave(r.date,r.empId,employees.find(e=>e.id===r.empId)?.name||r.empId)} disabled={busy} title="ลบใบลา" style={{background:"var(--card2)",color:"var(--tx3)",border:"1px solid var(--br)",padding:"2px 7px",fontSize:10,borderRadius:6}}>🗑</button>
                        </div>
                      </td>
                    </tr>);
                  })}
                </tbody>
              </table>
            }
          </div>
        </div>
      )}

      {/* EMPLOYEES */}
      {tab==="employees"&&(
        <div className="fade">
          <div style={{marginBottom:10}}><input placeholder="ค้นหา..." value={search} onChange={e=>setSearch(e.target.value)}/></div>
          <div className="card" style={{overflow:"hidden"}}>
            <table className="empTbl">
              <thead><tr><th>รหัส</th><th>ชื่อ</th><th>ตำแหน่ง</th><th>ตารางงาน</th><th>วันลา</th><th></th></tr></thead>
              <tbody>{filtered.map(e=>{ const used=Object.values(records).flatMap(d=>Object.entries(d)).filter(([eid,r])=>eid===e.id&&r.leaveType&&r.date?.startsWith(today().slice(0,4))).length;const maxL=e.maxLeaveDays??gSch?.maxLeaveDays??10;const left=Math.max(0,maxL-used);const hasWS=e.weekSchedule&&Object.keys(e.weekSchedule).length>0; return(
                <tr key={e.id} onClick={()=>setSelEmp(e)} style={{cursor:"pointer"}}>
                  <td className="mono" style={{color:"var(--acc)",fontWeight:600,fontSize:12}}>{e.id}</td>
                  <td><div style={{display:"flex",alignItems:"center",gap:8}}><span style={{fontSize:18}}><AvT v={e.avatar} name={e.name}/></span><div><div style={{fontWeight:600,fontSize:13,color:"var(--tx)",marginBottom:4}}>{e.name}</div><span style={{fontSize:9,padding:"1px 7px",borderRadius:20,background:e.role==="admin"?"var(--yellowBg)":"var(--accBg)",color:e.role==="admin"?"var(--yellow)":"var(--acc)"}}>{e.role==="admin"?"ผู้ดูแล":"พนักงาน"}</span></div></div></td>
                  <td style={{fontSize:11,color:"var(--tx2)"}}>{e.position||"—"}{e.department?`/${e.department}`:""}</td>
                  <td style={{fontSize:11}}>
                    {hasWS?<span className="pill" style={{background:"var(--yellowBg)",color:"var(--yellow)",fontSize:9}}>⚡ รายวัน</span>:<span style={{color:"var(--tx2)"}}>Default</span>}
                  </td>
                  <td className="mono" style={{color:"var(--purple)",fontWeight:600}}>{left}/{maxL}</td>
                  <td onClick={ev=>{ev.stopPropagation();delEmp(e.id);}}>{e.id!==user.id&&<button style={{background:"var(--redBg)",color:"var(--red)",border:"1px solid var(--red)40",padding:"4px 10px",fontSize:11,borderRadius:7}}>ลบ</button>}</td>
                </tr>
              );})}</tbody>
            </table>
          </div>
          {!showAdd&&<div style={{display:"flex",justifyContent:"flex-end",marginTop:12}}><button onClick={()=>setShowAdd(true)} style={{background:"var(--accBg)",color:"var(--acc)",border:"1px solid var(--acc)50",padding:"7px 14px",fontWeight:700,borderRadius:9,fontSize:12}}>+ เพิ่มพนักงานใหม่</button></div>}
          {showAdd&&<div className="card fade" style={{padding:20,marginTop:14}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <div className="sec" style={{marginBottom:0}}>เพิ่มพนักงานใหม่</div>
              <button onClick={()=>setShowAdd(false)} title="ปิด" style={{background:"var(--card2)",color:"var(--tx2)",border:"1px solid var(--br)",padding:"4px 10px",borderRadius:8,fontSize:13}}>✕</button>
            </div>
            <div style={{height:12}}/>
            <div style={{display:"grid",gap:10}}>
              <div style={{display:"grid",gridTemplateColumns:"1fr 2fr 1fr",gap:10}}>
                <div><label className="lbl">รหัส *</label><input placeholder="EMP003" value={newEmp.id} onChange={e=>setNewEmp({...newEmp,id:e.target.value.toUpperCase()})}/></div>
                <div><label className="lbl">ชื่อ-นามสกุล *</label><input placeholder="ชื่อพนักงาน" value={newEmp.name} onChange={e=>setNewEmp({...newEmp,name:e.target.value})}/></div>
                <div><label className="lbl">PIN *</label><input type="password" placeholder="••••" value={newEmp.pin} onChange={e=>setNewEmp({...newEmp,pin:e.target.value})}/></div>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10}}>
                <div><label className="lbl">ตำแหน่ง</label><input placeholder="สัตวแพทย์" value={newEmp.position} onChange={e=>setNewEmp({...newEmp,position:e.target.value})}/></div>
                <div><label className="lbl">แผนก</label><input placeholder="รักษา" value={newEmp.department} onChange={e=>setNewEmp({...newEmp,department:e.target.value})}/></div>
                <div><label className="lbl">บทบาท</label><select value={newEmp.role} onChange={e=>setNewEmp({...newEmp,role:e.target.value})}><option value="employee">พนักงาน</option><option value="admin">ผู้ดูแล</option></select></div>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10}}>
                <div><label className="lbl">เงินเดือน (฿)</label><input type="number" placeholder="25000" value={newEmp.salary} onChange={e=>setNewEmp({...newEmp,salary:e.target.value})}/></div>
                <div><label className="lbl">อีเมล</label><input placeholder="email@" value={newEmp.email} onChange={e=>setNewEmp({...newEmp,email:e.target.value})}/></div>
                <div><label className="lbl">วันเริ่มงาน</label><input type="date" value={newEmp.startDate} onChange={e=>setNewEmp({...newEmp,startDate:e.target.value})}/></div>
                <div><label className="lbl">🎂 วันเกิด</label><input type="date" value={newEmp.birthday||""} onChange={e=>setNewEmp({...newEmp,birthday:e.target.value})}/></div>
              </div>
            </div>
            <button onClick={addEmp} disabled={busy} style={{marginTop:14,background:"linear-gradient(135deg,var(--acc),var(--acc2))",color:"#fff",padding:"10px 22px",fontWeight:700,borderRadius:10}}>{busy?"กำลังบันทึก...":"+ เพิ่มพนักงาน"}</button>
          </div>}
        </div>
      )}


      {/* LOCATION */}
      {tab==="location"&&(
        <div className="fade">
          <div className="card2" style={{padding:"12px 16px",marginBottom:14,borderColor:lf.lat&&lf.lng?"var(--acc)50":"var(--yellow)60",background:lf.lat&&lf.lng?"var(--accBg)":"var(--yellowBg)"}}>
            <div style={{fontSize:13,fontWeight:700,color:lf.lat&&lf.lng?"var(--acc)":"var(--yellow)",marginBottom:4}}>{lf.lat&&lf.lng?"✓ ตั้งค่าแล้ว":"⚠ ยังไม่ได้ตั้งค่า"}</div>
            {lf.lat&&lf.lng&&<div className="mono" style={{fontSize:12,color:"var(--tx2)"}}>📍 {lf.name} · {lf.lat}, {lf.lng} · r={lf.radius}ม.</div>}
          </div>
          <div className="card" style={{padding:20}}>
            <div className="sec">แก้ไขพิกัดสำนักงาน</div>
            <div style={{display:"grid",gap:13}}>
              <div><label className="lbl">ชื่อสถานที่</label><input value={lf.name} onChange={e=>setLf({...lf,name:e.target.value})}/></div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <div><label className="lbl">Latitude</label><input type="number" step="0.00001" value={lf.lat} onChange={e=>setLf({...lf,lat:e.target.value})}/></div>
                <div><label className="lbl">Longitude</label><input type="number" step="0.00001" value={lf.lng} onChange={e=>setLf({...lf,lng:e.target.value})}/></div>
              </div>
              <div><label className="lbl">รัศมี: {lf.radius} ม.</label><input type="range" min="5" max="1000" step="5" value={lf.radius} onChange={e=>setLf({...lf,radius:e.target.value})}/></div>
            </div>
            <button onClick={()=>save("location",{name:lf.name,lat:+lf.lat,lng:+lf.lng,radius:+lf.radius})} disabled={busy} style={{marginTop:16,background:"linear-gradient(135deg,var(--acc),var(--acc2))",color:"#fff",padding:"11px 24px",fontWeight:700,borderRadius:10}}>{busy?"กำลังบันทึก...":"บันทึกพิกัด"}</button>
          </div>
        </div>
      )}

      {/* SCHEDULE */}
      {tab==="schedule"&&(
        <div className="fade">
          <div className="card2" style={{padding:"11px 16px",marginBottom:14,fontSize:12,color:"var(--tx2)",lineHeight:1.8,borderColor:"var(--yellow)40",background:"var(--yellowBg)"}}>
            <b style={{color:"var(--yellow)"}}>⚡ ตารางงาน Default</b> — ใช้สำหรับพนักงานที่ไม่ได้ตั้งตารางรายวัน<br/>
            <span style={{color:"var(--tx3)"}}>ตั้งรายบุคคล → กดที่ชื่อพนักงาน → แท็บ "ตารางงาน"</span>
          </div>
          <div className="card" style={{padding:20}}>
            <div className="sec">Default Schedule</div>
            <div style={{display:"grid",gap:14}}>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <div><label className="lbl">เวลาเข้างาน</label><input type="time" value={sf.startTime} onChange={e=>setSf({...sf,startTime:e.target.value})}/></div>
                <div><label className="lbl">เวลาออกงาน</label><input type="time" value={sf.endTime} onChange={e=>setSf({...sf,endTime:e.target.value})}/></div>
              </div>
              <div><label className="lbl">ผ่อนผันมาสาย: <strong>{sf.graceMins} น.</strong></label><input type="range" min="0" max="60" step="5" value={sf.graceMins} onChange={e=>setSf({...sf,graceMins:+e.target.value})}/></div>
              <div><label className="lbl">เวลาพักสูงสุด: <strong style={{color:"var(--yellow)"}}>{sf.breakLimitMins} น.</strong></label><input type="range" min="15" max="120" step="5" value={sf.breakLimitMins} onChange={e=>setSf({...sf,breakLimitMins:+e.target.value})}/></div>
              <div><label className="lbl">วันลาสูงสุด/ปี: <strong>{sf.maxLeaveDays} วัน</strong></label><input type="range" min="1" max="30" step="1" value={sf.maxLeaveDays} onChange={e=>setSf({...sf,maxLeaveDays:+e.target.value})}/></div>
              <div>
                <label className="lbl">วันทำงาน</label>
                <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>
                  {DAYS_TH.map((d,i)=>{ const on=sf.workDays.split(",").filter(Boolean).map(Number).includes(i); return(
                    <button key={i} onClick={()=>{ const cur=sf.workDays.split(",").filter(Boolean).map(Number);const nxt=on?cur.filter(x=>x!==i):[...cur,i].sort();setSf({...sf,workDays:nxt.join(",")}); }} style={{width:44,height:44,borderRadius:10,background:on?"var(--accBg)":"var(--card2)",color:on?"var(--acc)":"var(--tx3)",border:`1px solid ${on?"var(--acc)":"var(--br)"}`,fontWeight:on?700:400,fontSize:13}}>{d}</button>
                  );})}
                </div>
              </div>
            </div>
            <div style={{marginTop:16,background:"var(--accBg)",border:"1px solid var(--acc)40",borderRadius:10,padding:"12px 16px",fontSize:12,color:"var(--tx2)",lineHeight:2.2}}>
              <div style={{color:"var(--acc)",fontWeight:700,fontSize:10,letterSpacing:2,marginBottom:4}}>PREVIEW</div>
              <div>มาถึง {sf.startTime} → <b style={{color:"var(--acc)"}}>ตรงเวลา ✓</b></div>
              <div>มาถึง {addMin(sf.startTime,+sf.graceMins+1)} → <b style={{color:"var(--yellow)"}}>มาสาย {+sf.graceMins+1} นาที</b></div>
              <div>พัก {sf.breakLimitMins} น. → <b style={{color:"var(--yellow)"}}>หัก {sf.breakLimitMins} น. ✓</b></div>
              <div>พัก 30 น. → <b style={{color:"var(--yellow)"}}>ยังหัก {sf.breakLimitMins} น. (ceiling)</b></div>
              <div>พัก {+sf.breakLimitMins+5} น. → <b style={{color:"var(--red)"}}>หัก {+sf.breakLimitMins+5} น. (พักเกิน 5 น.) ⚠</b></div>
            </div>
            <button onClick={()=>save("schedule",{startTime:sf.startTime,endTime:sf.endTime,graceMins:sf.graceMins,workDays:sf.workDays,maxLeaveDays:sf.maxLeaveDays,breakLimitMins:sf.breakLimitMins})} disabled={busy} style={{marginTop:16,background:"linear-gradient(135deg,var(--acc),var(--acc2))",color:"#fff",padding:"11px 24px",fontWeight:700,borderRadius:10}}>{busy?"กำลังบันทึก...":"บันทึกตารางงาน"}</button>
          </div>
        </div>
      )}

      {/* CLINIC */}
      {tab==="clinicinfo"&&(
        <div className="fade">
          <div className="card" style={{padding:20}}>
            <div className="sec">ข้อมูลคลินิค</div>
            <div style={{display:"grid",gap:12}}>
              <div><label className="lbl">ชื่อคลินิค</label><input value={cf.name} onChange={e=>setCf({...cf,name:e.target.value})}/></div>
              <div><label className="lbl">ที่อยู่</label><textarea rows={2} value={cf.address} onChange={e=>setCf({...cf,address:e.target.value})} style={{resize:"vertical"}}/></div>
              <div><label className="lbl">เบอร์โทรศัพท์</label><input value={cf.phone} onChange={e=>setCf({...cf,phone:e.target.value})}/></div>
            </div>
            <button onClick={()=>save("clinic",cf)} disabled={busy} style={{marginTop:16,background:"linear-gradient(135deg,var(--acc),var(--acc2))",color:"#fff",padding:"11px 24px",fontWeight:700,borderRadius:10}}>{busy?"กำลังบันทึก...":"บันทึก"}</button>
          </div>
        </div>
      )}

      {selEmp&&<EmpModal emp={selEmp} gSch={gSch} records={records} busy={busy} onSave={updateEmp} onClose={()=>setSelEmp(null)} showToast={showToast} onReloadShifts={onReloadAll}/>}
    </div>
  );
}

// ─── Employee Modal ───────────────────────────────────────────────────────────
function EmpModal({emp,gSch,records,busy,onSave,onClose,showToast,onReloadShifts}){
  const[tab,setTab]=useState("info");
  const[schView,setSchView]=useState("cal"); // cal | week
  const[f,setF]=useState({
    name:emp.name||"",email:emp.email||"",phone:emp.phone||"",
    position:emp.position||"",department:emp.department||"",
    salary:emp.salary||"",startDate:emp.startDate||"",
    graceMins:emp.graceMins!=null?String(emp.graceMins):"",
    maxLeaveDays:emp.maxLeaveDays!=null?String(emp.maxLeaveDays):"",
    note:emp.note||"",avatar:emp.avatar||"🐾",role:emp.role||"employee",
    weekSchedule: emp.weekSchedule||null,
    birthday: emp.birthday||"",
  });
  const[newPin,setNewPin]=useState("");const[cfPin,setCfPin]=useState("");
  const[showEmoji,setShowEmoji]=useState(false);

  // Sync f state whenever emp prop updates (e.g. after save+reload)
  useEffect(()=>{
    setF(prev=>({
      ...prev,
      name:emp.name||"", email:emp.email||"", phone:emp.phone||"",
      position:emp.position||"", department:emp.department||"",
      salary:emp.salary||"", startDate:emp.startDate||"",
      note:emp.note||"", avatar:emp.avatar||"🐾", role:emp.role||"employee",
      weekSchedule:emp.weekSchedule||null,
      graceMins:emp.graceMins!=null?String(emp.graceMins):"",
      maxLeaveDays:emp.maxLeaveDays!=null?String(emp.maxLeaveDays):"",
      birthday:emp.birthday||"",
    }));
  },[emp.id, emp.birthday, emp.name, emp.avatar]);

  const myRecs=Object.entries(records).flatMap(([d,r])=>r[emp.id]?[{date:d,...r[emp.id]}]:[]).sort((a,b)=>b.date.localeCompare(a.date));
  const leaveUsed=myRecs.filter(r=>r.leaveType&&r.date.startsWith(today().slice(0,4))).length;
  const moHrs=myRecs.filter(r=>r.date.startsWith(today().slice(0,7))).reduce((x,r)=>x+(dm(r.checkIn,r.checkOut)||0),0);
  const maxL=+(f.maxLeaveDays||gSch?.maxLeaveDays||10);

  const saveInfo=()=>onSave({id:emp.id,name:f.name,email:f.email,phone:f.phone,position:f.position,department:f.department,salary:f.salary,startDate:f.startDate,note:f.note,avatar:f.avatar,role:f.role,birthday:f.birthday||''});
  const saveSch=()=>onSave({id:emp.id,graceMins:f.graceMins,maxLeaveDays:f.maxLeaveDays,weekSchedule:f.weekSchedule?JSON.stringify(f.weekSchedule):""});
  const savePin=()=>{ if(newPin.length<4){showToast(false,"PIN ต้องมีอย่างน้อย 4 ตัว");return;} if(newPin!==cfPin){showToast(false,"PIN ไม่ตรงกัน");return;} onSave({id:emp.id,pin:newPin}); };

  return(
    <div style={{position:"fixed",inset:0,zIndex:200,display:"flex",alignItems:"center",justifyContent:"center",padding:14,background:"rgba(0,0,0,.6)",backdropFilter:"blur(8px)"}} onClick={onClose}>
      {showEmoji&&<EmojiPicker value={f.avatar} onChange={av=>setF({...f,avatar:av})} onClose={()=>setShowEmoji(false)}/>}
      <div className="card" style={{width:"100%",maxWidth:520,maxHeight:"90vh",overflow:"auto",padding:0}} onClick={e=>e.stopPropagation()}>
        {/* Header */}
        <div style={{padding:"16px 20px 12px",borderBottom:"1px solid var(--br)",display:"flex",alignItems:"center",justifyContent:"space-between",position:"sticky",top:0,background:"var(--bg)",backdropFilter:"blur(20px)",zIndex:1}}>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <button onClick={()=>setShowEmoji(true)} style={{width:44,height:44,background:"var(--accBg)",border:"1.5px dashed var(--acc)",borderRadius:12,fontSize:24,display:"flex",alignItems:"center",justifyContent:"center",overflow:"hidden",padding:0}}>{isImgAv(f.avatar)?<img src={f.avatar} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:(f.avatar||"🐾")}</button>
            <div><div style={{fontWeight:700,color:"var(--tx)"}}>{emp.name}</div><div style={{fontSize:11,color:"var(--tx2)"}}>{emp.id}</div></div>
          </div>
          <button onClick={onClose} style={{background:"var(--card2)",color:"var(--tx2)",border:"1px solid var(--br)",padding:"6px 12px",fontSize:12}}>✕ ปิด</button>
        </div>

        {/* Quick stats */}
        <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:7,padding:"12px 16px 0"}}>
          {[["เดือนนี้",hm(moHrs),"var(--acc2)"],["ลาแล้ว/ปี",`${leaveUsed}/${maxL}`,"var(--purple)"],["รายการ",`${myRecs.length} วัน`,"var(--tx2)"]].map(([l,v,c])=>(
            <div key={l} className="card2" style={{padding:"8px",textAlign:"center"}}><div className="mono" style={{fontSize:16,fontWeight:700,color:c}}>{v}</div><div style={{fontSize:9,color:"var(--tx3)",marginTop:2}}>{l}</div></div>
          ))}
        </div>

        {/* Tabs */}
        <div style={{display:"flex",gap:5,padding:"10px 16px 0"}}>
          {[["info","📋","ข้อมูล"],["work","🕐","ตารางงาน"],["pin","🔑","PIN"]].map(([k,ic,lb])=>(
            <button key={k} onClick={()=>setTab(k)} style={{flex:1,padding:"7px",background:tab===k?"var(--accBg)":"var(--card2)",color:tab===k?"var(--acc)":"var(--tx2)",border:`1px solid ${tab===k?"var(--acc)":"var(--br)"}`,fontSize:12,borderRadius:9,fontWeight:tab===k?700:400}}>{ic} {lb}</button>
          ))}
        </div>

        <div style={{padding:"14px 16px 20px"}}>
          {tab==="info"&&(
            <div style={{display:"grid",gap:11}}>
              <div><label className="lbl">ชื่อ-นามสกุล</label><input value={f.name} onChange={e=>setF({...f,name:e.target.value})}/></div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <div><label className="lbl">ตำแหน่ง</label><input value={f.position} onChange={e=>setF({...f,position:e.target.value})}/></div>
                <div><label className="lbl">แผนก</label><input value={f.department} onChange={e=>setF({...f,department:e.target.value})}/></div>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <div><label className="lbl">อีเมล</label><input value={f.email} onChange={e=>setF({...f,email:e.target.value})}/></div>
                <div><label className="lbl">เบอร์โทรศัพท์</label><input value={f.phone} onChange={e=>setF({...f,phone:e.target.value})}/></div>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <div><label className="lbl">เงินเดือน (฿)</label><input type="number" value={f.salary} onChange={e=>setF({...f,salary:e.target.value})}/></div>
                <div><label className="lbl">วันเริ่มงาน</label><input type="date" value={f.startDate} onChange={e=>setF({...f,startDate:e.target.value})}/></div>
              </div>
              <div><label className="lbl">บทบาท</label><select value={f.role} onChange={e=>setF({...f,role:e.target.value})}><option value="employee">พนักงาน</option><option value="admin">ผู้ดูแล</option></select></div>
              <div><label className="lbl">🎂 วันเกิด</label><input type="date" value={f.birthday||""} onChange={e=>setF({...f,birthday:e.target.value})}/></div>
              <div><label className="lbl">หมายเหตุ</label><textarea rows={2} value={f.note} onChange={e=>setF({...f,note:e.target.value})} style={{resize:"vertical"}}/></div>
              <button onClick={saveInfo} disabled={busy} style={{background:"linear-gradient(135deg,var(--acc),var(--acc2))",color:"#fff",padding:10,fontWeight:700,borderRadius:10}}>{busy?"กำลังบันทึก...":"บันทึกข้อมูล"}</button>
            </div>
          )}
          {tab==="work"&&(
            <div style={{display:"flex",gap:4,padding:4,background:"var(--card2)",border:"1px solid var(--br)",borderRadius:12,marginBottom:12}}>
              {[["cal","📅 ปฏิทินกะ"],["week","⚙ ตารางประจำสัปดาห์"]].map(([k,l])=>(
                <button key={k} onClick={()=>setSchView(k)} style={{flex:1,minHeight:38,fontSize:13,fontWeight:700,background:schView===k?"var(--card)":"transparent",color:schView===k?"var(--acc)":"var(--tx2)",boxShadow:schView===k?"var(--shadow)":"none"}}>{l}</button>
              ))}
            </div>
          )}
          {tab==="work"&&schView==="cal"&&(
            <MyCalendar admin me={{...emp,weekSchedule:f.weekSchedule}} records={records} gSch={gSch} onReloadShifts={onReloadShifts} showToast={showToast}/>
          )}
          {tab==="work"&&schView==="week"&&(
            <div style={{display:"grid",gap:14}}>
              {/* Per-day schedule editor */}
              <WeekScheduleEditor
                value={f.weekSchedule}
                onChange={ws=>setF({...f,weekSchedule:ws})}
                globalSch={gSch}
              />
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <div><label className="lbl">ผ่อนผันมาสาย (น.)</label><input type="number" min="0" max="120" value={f.graceMins} onChange={e=>setF({...f,graceMins:e.target.value})} placeholder={`Default: ${gSch?.graceMins??15}`}/></div>
                <div><label className="lbl">วันลาสูงสุด/ปี</label><input type="number" min="0" max="60" value={f.maxLeaveDays} onChange={e=>setF({...f,maxLeaveDays:e.target.value})} placeholder={`Default: ${gSch?.maxLeaveDays??10}`}/></div>
              </div>
              <div style={{background:"var(--yellowBg)",border:"1px solid var(--yellow)40",borderRadius:9,padding:"10px 14px",fontSize:12,color:"var(--yellow)"}}>
                ⚡ ตารางรายวัน override ทุกค่า Default — ปล่อยว่างทุกวัน = ใช้ Default Schedule
              </div>
              <button onClick={saveSch} disabled={busy} style={{background:"linear-gradient(135deg,#5b21b6,#7c3aed)",color:"#fff",padding:10,fontWeight:700,borderRadius:10}}>{busy?"กำลังบันทึก...":"บันทึกตารางงาน"}</button>
            </div>
          )}
          {tab==="pin"&&(
            <div style={{display:"grid",gap:11}}>
              <div style={{background:"var(--redBg)",border:"1px solid var(--red)40",borderRadius:9,padding:"10px 14px",fontSize:12,color:"var(--red)"}}>⚠ การเปลี่ยน PIN จะมีผลทันที</div>
              <div><label className="lbl">PIN ใหม่ (อย่างน้อย 4 ตัว)</label><input type="password" placeholder="••••" value={newPin} onChange={e=>setNewPin(e.target.value)}/></div>
              <div><label className="lbl">ยืนยัน PIN</label><input type="password" placeholder="••••" value={cfPin} onChange={e=>setCfPin(e.target.value)}/></div>
              <button onClick={savePin} disabled={busy} style={{background:"linear-gradient(135deg,#b91c1c,#dc2626)",color:"#fff",padding:10,fontWeight:700,borderRadius:10}}>{busy?"กำลังบันทึก...":"ตั้ง PIN ใหม่"}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
