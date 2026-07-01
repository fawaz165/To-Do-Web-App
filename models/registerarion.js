import mongoose from 'mongoose';
import todo from './todo_model.js'
const Schema = mongoose.Schema;

const registerarion = new Schema({
  name: {
    type: String,
    required: true,
  },
  email: {
    type: String,
    required: true,
  },
  password: {
    type: String,
    required: true
  },


  todolist: [{
    title: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['Pending', 'Completed'],
      default: 'Pending'
    },
    dueDate: {
      type: Date,
      required: false
    },
    priority: {
      type: String,
      enum: ["High", "Medium", "Low"],
      default: "Medium"
    },
    category: {
      type: String,
      default: "General"
    },
    reminder: {
      type: Date
    }
  }]
})

export default mongoose.model('registerarion', registerarion)