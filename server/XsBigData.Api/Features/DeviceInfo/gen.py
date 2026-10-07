# -*- coding: utf-8 -*-
"""[已停用·历史脚本] 生成 NonglianwangEndpoints.cs:模板 + 内嵌老版静态点位 JSON。

历史用途:初版把老仓(nydsj_bi)的静态采集点清单 index_devices.json(6 园区 28 点)
以 @@POINTS@@ 占位替换的方式内嵌进 NonglianwangEndpoints.cs 的 CollectPointsJson 常量。

失效原因(审查修复 2026-10-07 A-7 标注;2026-09 仓库解耦时遗留):
本脚本引用的全是仓外绝对路径,在本仓(xsbigdata-react-github)均不存在——
  ① 点位源数据:C:/Users/Administrator/Documents/Claude/old/nydsj_bi/js/index_devices.json(旧仓,已与本仓解耦);
  ② 模板与输出:旧 xsbigdata 单体仓的 Features/DeviceInfo/(template.cs.txt 已随解耦删除,并未随迁本仓)。
两条腿同时断裂,脚本已不可运行,生成链路永久失效;
生成产物 NonglianwangEndpoints.cs 早已提交,此后转为常规手工维护——
点位清单如需调整,直接编辑该文件的 CollectPointsJson 常量即可,无需恢复本脚本。
保留本文件仅为留档,严禁在未重建模板与源数据路径前直接运行;若确认永不复用可整文件删除。
"""
import io
import json

d = json.load(open('C:/Users/Administrator/Documents/Claude/old/nydsj_bi/js/index_devices.json', encoding='utf-8'))
compact = json.dumps(d, ensure_ascii=False, separators=(',', ':'))

with io.open('C:/Users/Administrator/Documents/Claude/xsbigdata/server/XsBigData.Api/Features/DeviceInfo/template.cs.txt', encoding='utf-8') as f:
    tpl = f.read()

assert '@@POINTS@@' in tpl
tpl = tpl.replace('@@POINTS@@', compact.replace('"', '\\"'))

out = 'C:/Users/Administrator/Documents/Claude/xsbigdata/server/XsBigData.Api/Features/DeviceInfo/NonglianwangEndpoints.cs'
with io.open(out, 'w', encoding='utf-8') as f:
    f.write(tpl)
print('written, points json chars:', len(compact))
