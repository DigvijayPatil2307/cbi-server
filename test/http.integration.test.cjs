require('reflect-metadata');
const a=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Global,Module,ValidationPipe}=require('@nestjs/common');
const {ConfigModule}=require('@nestjs/config');
const {NestFactory}=require('@nestjs/core');
const {PrismaService}=require('../dist/modules/prisma/prisma.service');
const {AuthModule}=require('../dist/modules/auth/auth.module');
const {ProductsModule}=require('../dist/modules/products/products.module');
const {TransformInterceptor}=require('../dist/common/interceptors/transform.interceptor');
const {GlobalExceptionFilter}=require('../dist/common/exceptions/http-exception.filter');
const test = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { logoSvg } = require('../prisma/import-store-logo.cjs');
test('admin access, OTP recovery, catalog and draft HTTP contracts', async () => {
 Object.assign(process.env, {ADMIN_EMAIL:'admin@example.test',ADMIN_INITIAL_PASSWORD:'offline-initial-password',
   OTP_SECRET:'offline-test-otp-secret',RESEND_API_KEY:'test-key',RESEND_FROM_EMAIL:'sender@example.test',
   CORS_ALLOWED_ORIGINS:'http://localhost:3001',NODE_ENV:'development'});
 let admin, challenge, sentCode;
 const sessions=new Map();
 const products=[];
 const suppliers=[];
 let draft;
 const db={
  storeBranding:{
   async findUnique() {
    const source = readFileSync(join(__dirname,'fixtures','admin-photo.base64'),'utf8').trim();
    return { logoSvg: logoSvg(Buffer.from(source,'base64')) };
   },
  },
  adminAccount:{
   async findUnique({where}) { return admin && (where.id===admin.id || where.email===admin.email) ? admin : null; },
   async upsert({create}) { admin??={...create,credentialVersion:1}; return admin; },
   async findUniqueOrThrow() { return admin; },
   async update({data}) {
    for (const [key,value] of Object.entries(data)) {
     if(value !== undefined) admin[key]=key==='credentialVersion'?admin[key]+value.increment:value;
    }
    return admin;
   },
   async updateMany({where,data}) {
    if(where.credentialVersion!==admin.credentialVersion)return {count:0};
    await this.update({data});
    return {count:1};
   },
  },
  adminSession:{
   async create({data}){sessions.set(data.tokenHash,data);return data;},
   async findUnique({where}){const row=sessions.get(where.tokenHash);return row?{...row,admin}:null;},
   async deleteMany({where}){
    if(where.tokenHash) return {count:Number(sessions.delete(where.tokenHash))};
    if(where.adminId){sessions.clear();return{count:0};}
    return {count:0};
   },
  },
  passwordReset:{
   async findUnique(){return challenge?{...challenge,admin}:null;},
   async deleteMany({where}){
    if(!challenge || (where.challengeId && where.challengeId!==challenge.challengeId) ||
       (where.expiresAt && challenge.expiresAt<=where.expiresAt.gt) ||
       (where.attempts && challenge.attempts>=where.attempts.lt))return {count:0};
    challenge=null;
    return{count:1};
   },
   async updateMany(){challenge.attempts++;return{count:1};},
  },
  product:{
   async findMany(){return products;},
   async create({data}){const row={id:products.length+1,...data};products.push(row);return row;},
  },
  supplier:{
   async findMany(){return suppliers;},
   async create({data}){const row={id:suppliers.length+1,...data};suppliers.push(row);return row;},
  },
  workspaceDraft:{
   async findUnique(){return draft ?? null;},
   async create({data}){draft={revision:1,...data};return draft;},
   async updateManyAndReturn({where,data}){if(where.revision!==draft?.revision)return [];draft={...draft,data:data.data,revision:draft.revision+1};return [draft];},
  },
  async $queryRaw(_sql,adminId,challengeId,codeDigest,createdAt,expiresAt) {
    challenge={adminId,challengeId,codeDigest,createdAt,expiresAt,attempts:0};
    return [{admin_id:adminId}];
  },
  async $transaction(operation){return typeof operation==='function'?operation(db):Promise.all(operation);},
 };
 class TestDb {}
 Global()(TestDb);
 Module({providers:[{provide:PrismaService,useValue:db}],exports:[PrismaService]})(TestDb);
 class TestApp {}
 Module({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true}),TestDb,AuthModule,ProductsModule]})(TestApp);
 const app=await NestFactory.create(TestApp,{logger:false,abortOnError:false});
 const originalFetch=global.fetch;
 try{
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true}));
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());
  await app.listen(0,'127.0.0.1');
  const base=await app.getUrl()+'/api/v1/';
  global.fetch=async (url,options)=>{
   if(url==='https://api.resend.com/emails'){
    const email=JSON.parse(options.body);
    a.deepEqual(email.to,['admin@example.test']);
    sentCode=email.text.match(/\b\d{6}\b/)[0];
    return Response.json({id:'mock-mail'});
   }
   return originalFetch(url,options);
  };
  const client=(route,body,cookie,origin='http://localhost:3001', method)=>fetch(base+route,{
   method:method ?? (body===undefined?'GET':'POST'),
   headers:{Origin:origin,...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{})},
   body:body===undefined?undefined:JSON.stringify(body),
  });
  const identity={email:'admin@example.test',password:'offline-initial-password'};
  a.equal((await client('auth/session')).status,401);
  const logo = await client('branding/logo');
  a.equal(logo.status,200);
  a.match(logo.headers.get('content-type'),/^image\/svg\+xml/);
  a.match(logo.headers.get('cache-control'),/no-store/);
  a.match(await logo.text(),/href="data:image\/jpeg;base64,/);
  a.equal((await client('products')).status,401);
  a.equal((await client('auth/login',identity,undefined,'https://other.example.test')).status,403);
  const login=await client('auth/login',identity);
  a.equal(login.status,200,await login.clone().text());
  const setCookie=login.headers.get('set-cookie');
  a.match(setCookie,/HttpOnly/i);
  const cookie=setCookie.split(';')[0];
  a.equal((await client('auth/session',undefined,cookie)).status,200);
  a.equal((await client('profile')).status,401);
  const profile = await client('profile',undefined,cookie);
  a.equal((await profile.json()).data.displayName,'Store Admin');
  const details = {displayName:'  Shop Admin ',phone:'0012345'};
  a.equal((await client('profile',{...details,phone:'123abc'},cookie,undefined,'PATCH')).status,400);
  a.equal((await client('profile',{...details,email:'other@example.test'},cookie,undefined,'PATCH')).status,400);
  a.equal((await client('profile',{...details,photo:'bad'},cookie,undefined,'PATCH')).status,400);
  const savedProfile = await client('profile',details,cookie,undefined,'PATCH');
  a.deepEqual((await savedProfile.json()).data,{
   email:identity.email,role:'Store admin',displayName:'Shop Admin',phone:'0012345',photo:null,
  });
  const photo = readFileSync(join(__dirname,'fixtures','admin-photo.base64'),'utf8').trim();
  const uploaded = await client('profile',{...details,photo},cookie,undefined,'PATCH');
  a.equal(uploaded.status,200);
  a.equal((await uploaded.json()).data.photo,photo);
  a.equal((await (await client('profile',undefined,cookie)).json()).data.photo,photo);
  a.equal((await client('profile',{...details,phone:'',photo:null},cookie,undefined,'PATCH')).status,200);
  a.equal((await (await client('profile',undefined,cookie)).json()).data.photo,null);
  a.equal((await client('products',{name:'   ',brand:'Brand',unit:'Bags'},cookie)).status,400);
  a.equal((await client('products',{name:'Product',brand:'Brand',unit:'Bags'},cookie)).status,201);
  a.equal((await client('suppliers',{name:'Bad phone',phone:'12345',gstin:''},cookie)).status,400);
  a.equal((await client('suppliers',{name:'Bad GSTIN',phone:'0012345',gstin:'ab12'},cookie)).status,400);
  const supplier=await client('suppliers',{name:'  Sample supplier ',phone:'0012345',gstin:' 27aabcd1234e1z5 '},cookie);
  a.equal(supplier.status,201);
  a.equal((await supplier.json()).data.gstin,'27AABCD1234E1Z5');
  a.equal((await (await client('suppliers',undefined,cookie)).json()).data[0].phone,'0012345');
  const payload={revision:0,data:{requestId:crypto.randomUUID(),supplierId:'',date:'',transport:'',hamali:'0',lines:[{productId:1,quantity:'0.25',enteredRate:'0',offerPercent:'0',gstPercent:18}]}};
  a.equal((await client('drafts/purchase',{revision:0,data:{lines:['bad']}},cookie,undefined,'PUT')).status,400);
  a.equal((await client('drafts/purchase',payload,undefined,undefined,'PUT')).status,401);
  a.equal((await client('drafts/purchase',payload,cookie,undefined,'PUT')).status,200);
  a.deepEqual((await (await client('drafts/purchase',undefined,cookie)).json()).data.data,payload.data);
  a.equal((await client('drafts/purchase',{...payload,revision:2},cookie,undefined,'PUT')).status,409);
  a.equal((await client('drafts/unknown',undefined,cookie)).status,400);
  a.equal((await client('auth/forgot-password',{email:'other@example.test'})).status,200);
  a.equal(sentCode,undefined);
  a.equal((await client('auth/forgot-password',{email:identity.email})).status,200);
  a.ok(sentCode);
  const reset={email:identity.email,code:sentCode,password:'offline-replaced-password'};
  const wrong=String((Number(sentCode)+1)%1_000_000).padStart(6,'0');
  a.equal((await client('auth/reset-password',{...reset,code:wrong})).status,400);
  a.equal(challenge.attempts,1);
  const firstExpiry=challenge.expiresAt;
  challenge.expiresAt=new Date(0);
  a.equal((await client('auth/reset-password',reset)).status,400);
  challenge.expiresAt=firstExpiry;
  challenge.attempts=5;
  a.equal((await client('auth/reset-password',reset)).status,400);
  challenge.attempts=1;
  a.equal((await client('auth/reset-password',reset)).status,200);
  a.equal((await client('auth/reset-password',reset)).status,400);
  a.equal((await client('auth/session',undefined,cookie)).status,401);
  a.equal((await client('auth/login',identity)).status,401);
  const signedIn=await client('auth/login',{email:identity.email,password:reset.password});
  a.equal(signedIn.status,200);
  const newCookie=signedIn.headers.get('set-cookie').split(';')[0];
  const otherLogin=await client('auth/login',{email:identity.email,password:reset.password});
  const otherCookie=otherLogin.headers.get('set-cookie').split(';')[0];
  a.equal((await client('auth/forgot-password',{email:identity.email})).status,200);
  const changedPassword = {currentPassword:reset.password,newPassword:'new-profile-password',confirmation:'new-profile-password'};
  a.equal((await client('auth/change-password',{...changedPassword,confirmation:'different-password'},newCookie)).status,400);
  a.equal((await client('auth/change-password',{...changedPassword,currentPassword:'wrong-password'},newCookie)).status,400);
  const changed = await client('auth/change-password',changedPassword,newCookie);
  a.equal(changed.status,200);
  a.match(changed.headers.get('set-cookie'),/sg_admin_session=;/);
  a.equal((await client('auth/session',undefined,newCookie)).status,401);
  a.equal((await client('auth/session',undefined,otherCookie)).status,401);
  a.equal((await client('auth/reset-password',{...reset,code:sentCode})).status,400);
  a.equal((await client('auth/login',{email:identity.email,password:reset.password})).status,401);
  const relogin = await client('auth/login',{email:identity.email,password:changedPassword.newPassword});
  a.equal(relogin.status,200);
  const finalCookie = relogin.headers.get('set-cookie').split(';')[0];
  a.equal((await client('auth/logout',{},finalCookie)).status,200);
  a.equal((await client('auth/session',undefined,finalCookie)).status,401);
  } finally {global.fetch=originalFetch;await app.close();}
});
