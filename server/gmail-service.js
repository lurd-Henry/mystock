import nodemailer from 'nodemailer';

export function gmailService(env=process.env){
  const user=env.GMAIL_USER||'hackandtech2021@gmail.com';
  if(!env.GMAIL_APP_PASSWORD)throw new Error('Set GMAIL_APP_PASSWORD.');
  const mailer=nodemailer.createTransport({host:'smtp.gmail.com',port:465,secure:true,
    auth:{user,pass:env.GMAIL_APP_PASSWORD.replace(/\s/g,'')}});
  return {send:message=>mailer.sendMail({from:`MyStock <${user}>`,...message})};
}
