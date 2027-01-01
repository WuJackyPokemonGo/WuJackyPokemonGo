import pg from 'pg';
// int8 → number, like PGlite.
pg.types.setTypeParser(20,v=>Number(v));
export class PGlite{constructor(){this.c=new pg.Client({host:process.env.RACE_HOST,port:55432,user:'postgres',database:'race'});this.r=this.c.connect()}
 async query(s,p=[]){await this.r;return this.c.query(s,p)} async exec(s){await this.r;return this.c.query(s)} async close(){await this.c.end()}}
