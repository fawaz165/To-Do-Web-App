import jwt from 'jsonwebtoken';
import registerarion from '../models/registerarion.js';
import todo from '../models/todo_model.js';

export const savetodoControler = async(req,res,next)=>{
  const {title,description, dueDate, priority} = req.body;
  const token = req.cookies.jwt;

  const decodedToken = jwt.decode(token);
  const id = decodedToken.id;
  const newtodo = new todo({
    title,
    description,
    dueDate,
    priority
  })
  try{
    await newtodo.save();

    const registration = await registerarion.findById(id);
    registration.todolist.push(newtodo);
    await registration.save();

  }catch(err){
    console.log(err);}
  
  res.redirect('/todo')
}
export const formControler = (req,res,next)=>{
  res.render('form')
}
export const todoControler = async(req,res,next)=>{
  let todos;
  const token = req.cookies.jwt;

  const decodedToken = jwt.decode(token);
  const id = decodedToken.id;
  try{

      const todolist = await registerarion.findById(id);
      if (!todolist) {
        res.clearCookie('jwt');
        return res.redirect('/login');
      }
      todos = todolist.todolist;
      
      const priorityOrder = {
        High: 1,
        Medium: 2,
        Low: 3
      };

      const completedTasks = todos.filter(t => t.status === 'Completed');
      const pendingTasks = todos.filter(t => t.status !== 'Completed');

      // Sort by priority (High -> Medium -> Low)
      pendingTasks.sort((a, b) => (priorityOrder[a.priority] || 2) - (priorityOrder[b.priority] || 2));
      completedTasks.sort((a, b) => (priorityOrder[a.priority] || 2) - (priorityOrder[b.priority] || 2));
      const now = new Date();
      const overdueTasks = todos.filter(task => task.dueDate < now && task.status === 'Pending');
      
      const totalTasks = todos.length;
      const completedCount = completedTasks.length;
      const pendingCount = pendingTasks.length;
      res.render('todo', { todos, completedTasks, pendingTasks, overdueTasks, totalTasks, completedCount, pendingCount });

  }catch(err){
    console.error(err);
    res.redirect('/login');
  }
  

  
}

export const idControler =  async (req, res) => {
  const { id } = req.params;

  const token = req.cookies.jwt;

  const decodedToken = jwt.decode(token);
  const todoid = decodedToken.id;

  try {
    const finding_user = await registerarion.findById(todoid);
    const subdoc = finding_user.todolist.id(id);
    
    if (subdoc) {
      // Delete the matching copy in the global todos collection
      await todo.findByIdAndDelete(id);
      
      // Remove from user's list
      finding_user.todolist.pull(id);
      await finding_user.save();
    }


    res.redirect('/todo')

  } catch (err) {
    console.error(err);
    res.send('Error deleting Todo');}}

export const editFormController = async (req, res) => {
  const { id } = req.params;
  try {
    // Only look in the logged-in user's own list
    const userId = jwt.decode(req.cookies.jwt).id;
    const user = await registerarion.findById(userId);
    const foundTodo = user?.todolist.id(id);
    if (!foundTodo) return res.redirect('/todo');
    res.render('edit_form', { todo: foundTodo });
  } catch (err) {
    console.error(err);
    res.redirect('/todo');
  }
}

export const updateTodoController = async (req, res) => {
  const { id } = req.params;
  const { title, description, dueDate, status, priority, category, reminder } = req.body;
  const token = req.cookies.jwt;
  const decodedToken = jwt.decode(token);
  const userId = decodedToken.id;

  try {
    const finding_user = await registerarion.findById(userId);
    const subdoc = finding_user.todolist.id(id);
    
    if (subdoc) {
      // Update global
      await todo.findByIdAndUpdate(id, { title, description, dueDate, status, priority, category, reminder });
      
      // Update local directly in DB
      await registerarion.updateOne(
        { _id: userId, "todolist._id": id },
        { $set: { 
          "todolist.$.title": title, 
          "todolist.$.description": description, 
          "todolist.$.dueDate": dueDate,
          "todolist.$.status": status,
          "todolist.$.priority": priority,
          "todolist.$.category": category,
          "todolist.$.reminder": reminder
        } }
      );
    } else {
       // Fallback
       await registerarion.updateOne(
         { _id: userId, "todolist._id": id },
         { $set: { 
          "todolist.$.title": title, 
          "todolist.$.description": description, 
          "todolist.$.dueDate": dueDate,
          "todolist.$.status": status,
          "todolist.$.priority": priority,
          "todolist.$.category": category,
          "todolist.$.reminder": reminder
         } }
       );
    }

    res.redirect('/todo');
  } catch (err) {
    console.error(err);
    res.redirect('/todo');
  }
}

export const toggleTaskStatus = async (req, res) => {
  const { id } = req.params;
  const token = req.cookies.jwt;
  const decodedToken = jwt.decode(token);
  const userId = decodedToken.id;

  try {
    const user = await registerarion.findById(userId);
    const subdoc = user.todolist.id(id);

    if (subdoc) {
      const newStatus = subdoc.status === 'Completed' ? 'Pending' : 'Completed';
      
      // Update global
      await todo.findByIdAndUpdate(id, { status: newStatus });
      
      // Update local in DB safely
      await registerarion.updateOne(
        { _id: userId, "todolist._id": id },
        { $set: { "todolist.$.status": newStatus } }
      );
      
      // Update in memory for the stats calculation
      subdoc.status = newStatus;

      if (req.headers.accept && req.headers.accept.includes('application/json')) {
        const completedCount = user.todolist.filter(t => t.status === 'Completed').length;
        const pendingCount = user.todolist.length - completedCount;
        return res.json({ success: true, completed: completedCount, pending: pendingCount });
      }
    }
    res.redirect('/todo');
  } catch (err) {
    console.error(err);
    if (req.headers.accept && req.headers.accept.includes('application/json')) {
      return res.status(500).json({ success: false });
    }
    res.redirect('/todo');
  }
};

export const calendarController = async (req, res) => {
  const token = req.cookies.jwt;
  if (!token) return res.redirect('/login');
  
  const decodedToken = jwt.decode(token);
  const id = decodedToken.id;

  try {
    const user = await registerarion.findById(id);
    if (!user) return res.redirect('/login');
    
    const tasks = user.todolist;
    
    // Group tasks by date for the frontend as requested
    const tasksByDate = tasks.reduce((acc, task) => {
      if (task.dueDate) {
        const dateKey = new Date(task.dueDate).toISOString().split('T')[0];
        if (!acc[dateKey]) acc[dateKey] = [];
        acc[dateKey].push({
          title: task.title,
          priority: task.priority || 'Medium',
          status: task.status,
          description: task.description
        });
      }
      return acc;
    }, {});

    res.render('calendar', { tasksByDate });
  } catch (err) {
    console.error(err);
    res.redirect('/todo');
  }
};