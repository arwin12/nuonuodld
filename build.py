#!/usr/bin/env python3
"""把所有模块内联成一个可双击打开的「诺诺特工队.html」。用法: python3 build.py"""
import base64, json, pathlib, re

root = pathlib.Path(__file__).resolve().parent
html = (root / "index.html").read_text("utf-8")
m = re.search(r'<script type="importmap">(.*?)</script>', html, re.S)
imports = json.loads(m.group(1))["imports"]
# data: 模块不能用相对路径，把 three 的内部引用也改成裸模块名
imports["three/core"] = "./vendor/three.core.js"
out = {}
for name, path in imports.items():
    src = (root / path).read_text("utf-8").replace("'./three.core.js'", "'three/core'")
    out[name] = "data:text/javascript;charset=utf-8;base64," + base64.b64encode(src.encode()).decode()
html = html.replace(m.group(0), '<script type="importmap">' + json.dumps({"imports": out}) + "</script>")
css = (root / "src/style.css").read_text("utf-8")
html = html.replace('<link rel="stylesheet" href="src/style.css">', "<style>\n" + css + "</style>")
dst = root / "诺诺特工队.html"
dst.write_text(html, "utf-8")
print(dst, f"{dst.stat().st_size / 1e6:.1f} MB")
