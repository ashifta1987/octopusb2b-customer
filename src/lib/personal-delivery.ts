type Delivery = {company:string; phone:string; country:string; address:string; city:string; state:string; postal:string};

export async function personalDelivery(client: unknown, orgIds:string[]) {
  if (orgIds.length !== 1) return null;
  const api = client as { rpc(name:string, args:{p_org:string}):Promise<{data:Delivery|null;error:unknown}> };
  const {data,error} = await api.rpc("my_personal_delivery",{p_org:orgIds[0]});
  return error ? null : data;
}

export function forCheckout(saved:Delivery|null, country:string, postcode:string) {
  if (!saved || saved.country !== country || (postcode && postcode.toUpperCase() !== saved.postal.toUpperCase())) return null;
  return {
    personal:true, name:saved.company, phone:saved.phone, orderNumber:"",
    address:{line1:saved.address,line2:"",city:saved.city,region:saved.state,postalCode:saved.postal},
  };
}
