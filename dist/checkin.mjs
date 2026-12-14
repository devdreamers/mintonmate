const endpoint='/api/join/'+location.pathname.split('/').pop();
const form=document.querySelector('form'), feedback=document.querySelector('#feedback');
try{
  const response=await fetch(endpoint);
  const data=await response.json();
  if(!response.ok)throw Error(data.error);
  document.querySelector('#meeting').textContent=data.date+' · '+data.title;
  form.hidden=false;
  feedback.textContent='';
}catch(err){feedback.textContent=err.message||'모임 정보를 불러오지 못했어요.'}
form.onsubmit=async event=>{
  event.preventDefault();
  const button=form.querySelector('button');
  button.disabled=true;
  const body=Object.fromEntries(new FormData(form));
  try{
    const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await res.json();
    if(!res.ok)throw Error(data.error);
    form.hidden=true;
    feedback.textContent=body.name.trim()+' 님, 출석했어요.';
  }catch(err){feedback.textContent=err.message||'잠시 후 다시 시도해 주세요.'}
  finally{button.disabled=false}
};
