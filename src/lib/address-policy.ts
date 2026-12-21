// Destinations where a postal code is not normally required (UPU General Addressing Issues).
const optional=new Set("AE AO AQ AG AW BS BZ BJ BO BQ BW BF BI CM CF TD KM CG CK CI CW DM GQ ER FJ GM GD HK JM KP LY ML MO MR QA RW ST SC SL SX SB SO SS SR SY TG TK TO TV UM VU YE ZW".split(" "));
export function optionalPostal(country:string){return optional.has(country.toUpperCase())}
export function regionLabel(country:string){return country==="AE"?"Emirate":country==="QA"?"Municipality":"State / region"}
