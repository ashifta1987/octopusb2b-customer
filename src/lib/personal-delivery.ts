type Delivery = {company:string; phone:string; country:string; address:string; city:string; state:string; postal:string};

export async function personalDelivery(client: unknown, orgIds:string[]) {
  if (orgIds.length !== 1) return null;
  const api = client as { rpc(name:string, args:{p_org:string}):Promise<{data:Delivery|null;error:unknown}> };
  const {data,error} = await api.rpc("my_personal_delivery",{p_org:orgIds[0]});
  return error ? null : data;
}
