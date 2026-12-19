import {photoDigest} from './model.mjs';
export async function photoOf(file){
 if(!file||!(['image/jpeg','image/png','image/webp','image/heic','image/heif','image/avif'].includes(file.type)||!file.type&&/\.(jpe?g|png|webp|hei[cf]|avif)$/i.test(file.name))||file.size>35_000_000)throw Error('invalid-image');
 let img,url;
 try{try{img=await createImageBitmap(file,{imageOrientation:'from-image'});}catch{
  url=URL.createObjectURL(file);img=new Image();img.src=url;await img.decode();
 }
 const f=Math.min(1,1600/Math.max(img.width,img.height)),w=Math.max(1,Math.round(img.width*f)),h=Math.max(1,Math.round(img.height*f));
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d',{alpha:false});ctx.fillStyle='#f4efec';ctx.fillRect(0,0,w,h);ctx.drawImage(img,0,0,w,h);
 let jpeg='';for(const q of [.83,.69,.54,.40]){jpeg=canvas.toDataURL('image/jpeg',q).split(',')[1];if(jpeg.length<=2400000)break;}
 return {w,h,jpeg,digest:await photoDigest(jpeg)};
 }catch{throw Error('invalid-image');}finally{img?.close?.();if(url)URL.revokeObjectURL(url);}
}
