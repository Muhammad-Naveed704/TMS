import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { audit, currentSessionHash, requireUser } from "@/lib/server/auth";
import { AuthError } from "@/lib/server/auth-errors";
import { db } from "@/lib/server/db";

const schema=z.object({current_password:z.string().min(8),new_password:z.string().min(10).max(200).regex(/[A-Z]/,"Include an uppercase letter").regex(/[a-z]/,"Include a lowercase letter").regex(/[0-9]/,"Include a number")});
export async function POST(request:Request){try{const user=await requireUser();const input=schema.parse(await request.json());const result=await db().query("UPDATE users SET password_hash=crypt($1,gen_salt('bf',12)),force_password_change=false WHERE id=$2 AND password_hash=crypt($3,password_hash) RETURNING id",[input.new_password,user.id,input.current_password]);if(!result.rowCount)throw new AuthError("Current password is incorrect",403);const ended=await db().query("DELETE FROM auth_sessions WHERE user_id=$1 AND token_hash IS DISTINCT FROM $2",[user.id,await currentSessionHash()]);await audit(user,"password.changed","user",user.id,{other_sessions_ended:ended.rowCount});return ok({changed:true});}catch(error){return apiError(error);}}
