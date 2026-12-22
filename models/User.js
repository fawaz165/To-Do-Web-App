import mongoose from 'mongoose';

const legacyTodoSchema = new mongoose.Schema(
  {
    title: String,
    description: String,
    status: {
      type: String,
      enum: ['Pending', 'Completed'],
      default: 'Pending',
    },
    dueDate: Date,
    priority: {
      type: String,
      enum: ['High', 'Medium', 'Low'],
      default: 'Medium',
    },
    category: {
      type: String,
      default: 'General',
    },
    reminder: Date,
  },
  { _id: true }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    password: {
      type: String,
      required: true,
    },
    // Legacy embedded array retained strictly for backward-compatible migration
    todolist: {
      type: [legacyTodoSchema],
      default: undefined,
    },
  },
  { timestamps: true }
);

export default mongoose.model('User', userSchema, 'registerarions');
