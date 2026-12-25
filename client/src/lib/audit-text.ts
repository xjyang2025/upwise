// The activity log in plain words. The server records short codes ("grade.release"); people read sentences.
const SAY: Record<string, [string, string]> = {
  "activity.create": ["made an activity", "创建了练习活动"], "activity.from_key": ["made an activity from an answer key", "用答案创建了练习活动"], "activity.generate": ["made an activity from a material", "用资料创建了练习活动"], "activity.publish_many": ["published several activities", "批量发布了练习活动"], "activity.publish": ["published an activity", "发布了练习活动"],
  "announcement.create": ["posted an announcement", "发布了公告"], "announcement.update": ["changed an announcement", "修改了公告"], "announcement.delete": ["deleted an announcement", "删除了公告"],
  "answer_key.confirm": ["confirmed an answer key", "确认了答案"], "answer_key.delete": ["deleted an answer key", "删除了答案"], "answer_key.edit_text": ["changed an answer key", "修改了答案"], "answer_key.from_activity": ["made an answer key from an activity", "用练习活动创建了答案"], "answer_key.rename": ["renamed an answer key", "重命名了答案"], "answer_key.upload": ["uploaded an answer key", "上传了答案"],
  "assignment.close": ["closed homework", "关闭了作业"], "assignment.create": ["made homework", "创建了作业"], "assignment.deadline_change": ["changed a homework deadline", "修改了作业截止时间"], "assignment.delete": ["deleted homework", "删除了作业"], "assignment.publish": ["published homework", "发布了作业"], "assignment.update": ["changed homework", "修改了作业"],
  "assistant.ask": ["asked the teaching assistant", "使用了教学助手"], "attendance.record": ["took a register", "完成了点名"],
  "auth.login": ["signed in", "登录了"], "auth.login_failed": ["tried to sign in with a wrong password", "登录时密码错误"], "auth.password_change": ["changed their password", "修改了密码"], "auth.password_reset": ["reset their password", "重设了密码"], "auth.register": ["created an account", "注册了账号"], "auth.reset_requested": ["asked for a password reset", "申请重设密码"], "auth.reset_requested_unknown": ["asked for a password reset for an unknown email", "用未注册的邮箱申请重设密码"],
  "class.create": ["made a class", "创建了班级"], "class.update": ["changed a class", "修改了班级"], "course.create": ["made a course", "创建了课程"], "course.update": ["changed a course", "修改了课程"], "course.delete": ["deleted a course", "删除了课程"],
  "enrol.add": ["added a student to a class", "把学生加入了班级"], "enrol.join_code": ["joined a class with a code", "用班级代码加入了班级"], "enrol.remove": ["removed a student from a class", "把学生移出了班级"],
  "export.assignment_csv": ["downloaded homework marks", "下载了作业分数"], "export.gradebook": ["downloaded a gradebook", "下载了成绩册"],
  "fee.adjust": ["added a charge or discount", "添加了费用或折扣"], "fee.delete": ["deleted a payment, charge or discount", "删除了付款、费用或折扣"], "fee.bulk_delete": ["deleted several payments", "删除了多笔付款"], "fee.plan": ["changed how someone pays", "修改了收费方式"], "fee.record": ["recorded a payment", "记录了付款"], "fee.update": ["corrected a payment", "更正了付款"],
  "feedback.update": ["updated some feedback", "更新了反馈状态"], "grade.bulk_release": ["sent marks to students", "把分数发给了学生"], "grade.change_after_release": ["changed a mark after sending it", "修改了已发出的分数"], "grade.release": ["sent a mark to a student", "把分数发给了学生"], "guardian.email": ["emailed a parent", "给家长发了邮件"],
  "lesson.book": ["booked lessons", "安排了课程"], "lesson.create": ["made a lesson", "创建了课堂"], "lesson.reschedule": ["moved a lesson", "调整了课程时间"], "lesson.update": ["changed a lesson", "修改了课堂"], "material.create": ["added a material", "添加了资料"], "material.delete": ["deleted a material", "删除了资料"],
  "pet.adopt": ["chose a pet", "领养了宠物"], "shop.buy": ["bought something for a pet", "在商店买了东西"], "report.create": ["made a progress report", "创建了进度报告"], "report.delete": ["deleted a progress report", "删除了进度报告"], "report.share": ["shared a progress report", "分享了进度报告"], "report.unshare": ["stopped sharing a progress report", "停止分享进度报告"],
  "sample.open": ["opened the sample", "打开了示范账号"], "sample.reset": ["started the sample afresh", "重新开始了示范"], "settings.update": ["changed the settings", "修改了设置"], "student.contact": ["changed a parent's contact details", "修改了家长联系方式"],
  "submission.create": ["handed in work", "提交了作业"], "submission.return": ["returned work for changes", "把作业退回修改"], "submission.take_back": ["took work back", "撤回了作业"], "topic.delete": ["deleted a topic", "删除了主题"],
  "user.bulk_import": ["added people from a file", "从文件导入了人员"], "user.create": ["added a person", "添加了人员"], "user.onboarded": ["finished setting up", "完成了账号设置"], "user.reset_password": ["reset someone's password", "重设了他人的密码"], "user.role_change": ["changed someone's role", "修改了他人的角色"], "user.update": ["changed someone's details", "修改了人员资料"], "user.active": ["enabled an account", "启用了账号"], "user.disabled": ["disabled an account", "停用了账号"], "user.delete": ["deleted an account", "删除了账号"],
  "writing.auto_submit": ["had a timed essay handed in automatically", "的限时作文已自动提交"], "writing.extend": ["gave extra time for an essay", "延长了作文时间"], "writing.start": ["started a timed essay", "开始写限时作文"], "writing.submit": ["handed in an essay", "提交了作文"],
};
const zh = () => document.documentElement.lang.startsWith("zh");
export const auditText = (action: string) => SAY[action]?.[zh() ? 1 : 0] ?? action.replace(/[._]/g, " ");

/** The useful part of an entry's details: names, amounts and dates, never internal ids. */
export function auditDetails(d: any): string {
  if (!d || typeof d !== "object") return "";
  return Object.entries(d).filter(([k, v]) => v !== null && v !== "" && typeof v !== "object" && !/(^|_)ids?$|^created_at$|_by$|_json$/.test(k))
    .map(([k, v]) => `${k.replace(/_cents$/, "").replace(/_/g, " ")}: ${/_cents$/.test(k) ? (Number(v) / 100).toFixed(2) : v}`).join(" · ");
}
