import {getViewer} from '@/lib/viewer'
import {handle} from './handler.mjs'
export const dynamic='force-dynamic'
export const runtime='nodejs'
export function GET(request){return handle(request,process.env,getViewer)}
export function POST(request){return handle(request,process.env,getViewer)}
