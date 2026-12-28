'use client';
import {useEffect,useState} from 'react';
export function ThemeToggle(){
 const [night,setNight]=useState(false);
 useEffect(()=>{let on=false;try{on=localStorage.getItem('abyar-theme')==='dark';}catch{}document.documentElement.dataset.theme=on?'dark':'light';setNight(on);},[]);
 function toggle(){const on=!night;document.documentElement.dataset.theme=on?'dark':'light';setNight(on);try{localStorage.setItem('abyar-theme',on?'dark':'light');}catch{}}
 return <button className="link" type="button" aria-pressed={night} onClick={toggle}>{night?'الوضع الفاتح':'الوضع الداكن'}</button>;
}
export function PrintButton(){return <button type="button" className="secondary" onClick={()=>window.print()}>طباعة / PDF</button>;}
