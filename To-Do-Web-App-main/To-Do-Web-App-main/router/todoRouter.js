import express from 'express';

import { savetodoControler,formControler,todoControler,idControler, editFormController, updateTodoController, toggleTaskStatus, calendarController } from '../controler/todoControler.js';

const router  = express.Router();

router.delete('/todo/:id',idControler);
router.post('/todo/save',savetodoControler);
router.get('/todo/new',formControler);
router.get('/todo',todoControler);
router.get('/todo/edit/:id', editFormController);
router.put('/todo/:id', updateTodoController);
router.post('/toggle-status/:id', toggleTaskStatus);
router.get('/calendar', calendarController);

export default router;
