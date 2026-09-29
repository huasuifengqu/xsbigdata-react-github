# -*- coding: utf-8 -*-
"""生成 NonglianwangEndpoints.cs:模板 + 内嵌老版静态点位 JSON。"""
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
