import mongoose from "mongoose";

const chatSchema=new mongoose.Schema(

{

user:{
type:mongoose.Schema.Types.ObjectId,
ref:"User",
required:true
},

question:String,

answer:String

},
{
timestamps:true
}

);

export default mongoose.model("ChatHistory",chatSchema);