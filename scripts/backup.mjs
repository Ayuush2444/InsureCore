import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";
import {readFile,writeFile} from "node:fs/promises";
const [operation,input,output]=process.argv.slice(2);
const secret=process.env.BACKUP_KEY??"";
if(!["encrypt","decrypt"].includes(operation)||!input||!output||!/^\p{ASCII_Hex_Digit}{64}$/u.test(secret))
  throw new Error("Use encrypt|decrypt input output with BACKUP_KEY set to 64 hexadecimal digits");
const key=Buffer.from(secret,"hex");
const payload=await readFile(input);
let result;
if(operation==="encrypt"){
  const nonce=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",key,nonce);
  const ciphertext=Buffer.concat([cipher.update(payload),cipher.final()]);
  result=Buffer.concat([nonce,cipher.getAuthTag(),ciphertext]);
}else{
  if(payload.length<28)throw new Error("Invalid encrypted backup");
  const decipher=createDecipheriv("aes-256-gcm",key,payload.subarray(0,12));
  decipher.setAuthTag(payload.subarray(12,28));
  result=Buffer.concat([decipher.update(payload.subarray(28)),decipher.final()]);
}
await writeFile(output,result,{flag:"wx"});

