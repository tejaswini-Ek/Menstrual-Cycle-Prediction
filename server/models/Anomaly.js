import mongoose from "mongoose";

const anomalySchema=new mongoose.Schema(

{

user:{
type:mongoose.Schema.Types.ObjectId,
ref:"User",
required:true
},

type:{
type:String
},

severity:{
type:String,
enum:["Low","Medium","High"]
},

description:{
type:String
},

resolved:{
type:Boolean,
default:false
}

},
{
timestamps:true
}

);

export default mongoose.model("Anomaly",anomalySchema);