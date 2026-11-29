import {describe,it,expect} from 'vitest';
import {connect} from '../src/db.js';

describe('database transaction ownership',()=>{
  it('keeps unrelated queries outside a transaction and releases the connection after rollback',async()=>{
    const db=await connect('sqlite::memory:');
    try{
      await db.exec('CREATE TABLE transaction_probe(key TEXT PRIMARY KEY,value TEXT NOT NULL)');
      let started!:()=>void;let release!:()=>void;
      const transactionStarted=new Promise<void>(resolve=>{started=resolve;});
      const held=new Promise<void>(resolve=>{release=resolve;});
      const transaction=db.transaction(async tx=>{
        await tx.query('INSERT INTO transaction_probe(key,value) VALUES(?,?)',['inside','rolled back']);
        started();await held;
        throw new Error('rollback probe');
      });
      await transactionStarted;
      let externalFinished=false;
      const outside=db.query('INSERT INTO transaction_probe(key,value) VALUES(?,?) RETURNING key',['outside','committed']).then(rows=>{externalFinished=true;return rows;});
      expect(externalFinished).toBe(false);
      release();
      await expect(transaction).rejects.toThrow('rollback probe');
      await expect(outside).resolves.toHaveLength(1);
      expect(await db.query('SELECT key,value FROM transaction_probe ORDER BY key')).toEqual([{key:'outside',value:'committed'}]);
    }finally{await db.close();}
  });
});
