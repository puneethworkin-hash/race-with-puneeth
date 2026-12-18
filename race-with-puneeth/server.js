const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, pingInterval: 10000, pingTimeout: 20000 });
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => res.json({ ok: true, game: 'RACE WITH PUNEETH' }));
const rooms = new Map();
const TRACKS = new Set(['city','forest','desert','mountain']);
const CARS = new Set(['volt','scarlet','ocean','shadow']);
const cleanName = v => String(v || '').trim().replace(/[<>]/g,'').slice(0,16) || 'Racer';
function code(){let s;do{s=Math.random().toString(36).slice(2,8).toUpperCase();}while(rooms.has(s));return s;}
function publicRoom(r){return {code:r.code,track:r.track,laps:r.laps,status:r.status,hostId:r.hostId,winner:r.winner,players:[...r.players.values()].map(p=>({...p,input:undefined}))};}
function emitRoom(r){io.to(r.code).emit('room:update',publicRoom(r));}
function leaveRoom(socket){const code=socket.data.room;if(!code)return;const r=rooms.get(code);socket.leave(code);socket.data.room=null;if(!r)return;r.players.delete(socket.id);if(r.hostId===socket.id){const next=r.players.keys().next();r.hostId=next.done?null:next.value;}if(!r.players.size){rooms.delete(code);return;}emitRoom(r);}
io.on('connection',socket=>{
 socket.on('room:create',data=>{leaveRoom(socket);const track=TRACKS.has(data?.track)?data.track:'city',car=CARS.has(data?.car)?data.car:'volt';const r={code:code(),track,laps:Math.max(1,Math.min(7,Number(data?.laps)||3)),status:'waiting',hostId:socket.id,winner:null,players:new Map()};r.players.set(socket.id,{id:socket.id,name:cleanName(data?.name),car,progress:0,lap:0,lane:0,speed:0,finished:false,input:{}});rooms.set(r.code,r);socket.join(r.code);socket.data.room=r.code;socket.emit('room:created',{code:r.code,track:r.track,laps:r.laps,playerId:socket.id});emitRoom(r);});
 socket.on('room:join',data=>{const r=rooms.get(String(data?.code||'').trim().toUpperCase());if(!r)return socket.emit('room:error','Room code not found. Check the code and try again.');if(r.status!=='waiting')return socket.emit('room:error','This race has already started.');if(r.players.size>=4)return socket.emit('room:error','This room is full (maximum 4 players).');leaveRoom(socket);r.players.set(socket.id,{id:socket.id,name:cleanName(data?.name),car:CARS.has(data?.car)?data.car:'volt',progress:0,lap:0,lane:0,speed:0,finished:false,input:{}});socket.join(r.code);socket.data.room=r.code;socket.emit('room:joined',{code:r.code,track:r.track,laps:r.laps,playerId:socket.id});emitRoom(r);});
 socket.on('race:start',data=>{const r=rooms.get(String(data?.code||'').toUpperCase());if(!r||r.hostId!==socket.id||r.status!=='waiting')return;r.status='running';r.startedAt=Date.now();emitRoom(r);socket.to(r.code).emit('race:started');socket.emit('race:started');});
 socket.on('player:input',data=>{const r=rooms.get(socket.data.room);if(!r||r.status!=='running'||data?.code!==r.code)return;const p=r.players.get(socket.id);if(!p||p.finished)return;const i=data.input||{};p.input={accelerate:!!i.accelerate,brake:!!i.brake,left:!!i.left,right:!!i.right};});
 socket.on('disconnect',()=>leaveRoom(socket));
});
setInterval(()=>{for(const r of rooms.values()){if(r.status!=='running')continue;for(const p of r.players.values()){const i=p.input||{};p.speed=Math.max(0,Math.min(1.0,p.speed+(i.accelerate?.012:-.004)-(i.brake?.025:0)));if(p.finished)continue;if(i.left)p.lane=Math.max(-1, p.lane-.035);if(i.right)p.lane=Math.min(1,p.lane+.035);p.progress+=p.speed*.0026;p.lap=Math.min(r.laps,Math.floor(p.progress));if(p.progress>=r.laps){p.finished=true;p.speed=0;if(!r.winner){r.winner={id:p.id,name:p.name};r.status='finished';io.to(r.code).emit('race:finished',r.winner);}}}emitRoom(r);}},50);
const port=process.env.PORT||3000;server.listen(port,'0.0.0.0',()=>console.log(`RACE WITH PUNEETH server listening on ${port}`));
