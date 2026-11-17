export async function handleMe(req,res) {
  if (!req.user) return res.status(401).json({success:false,message:'Belum login.'});
  return res.json({success:true,message:'Sesi aktif.',user:req.user});
}
