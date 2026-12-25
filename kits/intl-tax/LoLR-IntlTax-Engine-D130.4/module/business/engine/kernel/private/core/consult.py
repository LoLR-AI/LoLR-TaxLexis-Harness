"""Offline consultation service: authority, evidence, scope, comparison and client view."""
from decimal import Decimal
from . import catalog, formulas
from .policy import register, shape, require, day, text, attest

from .conditional import estimate
from .controls import BLOCK,explain

WHY = {
    "event_missing":"尚无对应的原始事件，请调取发生时的记录",
    "event_history":"同源记录冲突或更正链不完整，请向出具方核对缺失版本、先后顺序和生效时间",
    "event_conflict":"独立明细之间存在差异，请核对各笔业务及出具方更正记录",
    "original_missing":"请补交缺失的原始凭据，转录件不能替代",
    "original_conflict":"两份原始凭据不一致，请核实对应的业务记录",
    "confirm_change":"两份新原件均与旧材料不符，请核实更正依据和生效版本",
    "missing_reference":"请补齐经核验的原始记录",
    "not_integer":"此处须为整数，请复核原始数量", "above_ceiling":"超过允许上限，请核对原始记录",
    "below_floor":"低于允许下限，请核对原始记录","value_outside_dictionary":"记录值超出可识别范围",
    "await_recheck":"已启动独立复核，请补齐另一方原始记录",
    "missing":"请补齐原始记录", "conflict":"来源不一致，请核对原件并提交更正",
    "need_origin":"请提供另一独立来源，转录件仍按同一来源处理",
    "missing_facts":"尚缺适用条件或例外信息", "exception":"命中排除情形，请复核其他可用依据",
    "conditions":"不满足本项条件，请核对适用范围", "outside_period":"没有覆盖该日期的有效版本",
    "revoked":"依据已撤回，请确认有效版本", "no_scope":"本范围缺少依据",
    "invalid_query":"请检查适用范围与日期", "calculation":"未完成复算，请核对输入与公式",
    "comparison":"选项未全部核清，暂不排序", "incomparable":"单位或精度不一致，无法排序",
    "overlap":"同一日期有多个适用版本，请确认优先顺序", "no_option":"没有符合约束的选项",
    "ordering":"前后顺序矛盾，请核对两项原始记录"
}

def evaluate(pack, order, registry):
    require('controls'not in order or 'events'in order,'no_events')
    cards,deps = register(pack)
    shape(order,"package subject object as_of scope objective observations","purpose events controls")
    require(order.get("purpose","operative") in ("operative","advisory"),"purpose")
    require(text(order["package"])==pack["key"],"wrong_package")
    text(order["subject"]); text(order["object"])
    mode = order["objective"]
    require(mode in ("report","min","max"),"objective")
    specs = pack["fields"]
    facts,bad,trace,review = attest(order,specs,registry,pack)
    attrs = {k:v for k,v in facts.items() if specs[k]["unit"]=="enum"}
    sel = catalog.select_rule(cards,pack["key"],text(order["scope"]),day(order["as_of"]),attrs)
    payload = dict(status="hold",values={},decision=[],issues={},notes=[],excluded=[],checked=[],
                   provenance=trace,reconciliation=review,simulation=True,issued=False,verified=facts,selection=sel,
                   package_digest=catalog.fingerprint(pack),request_digest=catalog.fingerprint(order),
                   registry_digest=catalog.fingerprint(registry))
    comments = payload["notes"]
    commentary={"replace":"已按独立记录与更正资料重新核对","retain":"更正与独立记录不符，沿用初报",
                "independent_recheck":"按两份独立复核记录重新核对"}
    if review["method"] in commentary:
        affected=review.get("disputed") or review.get("changed",[])
        comments.append(commentary[review["method"]]+("，涉及"+"、".join(specs[k]["label"] for k in affected) if affected else "")+"。")
    if review["method"] in ("guarded","originals"):
        comments.append("已验两路原件签名。签名无法证明录入值无误。")
        differences=[specs[k]["label"]for k in review["disputed"] if k in facts]
        if differences:
            comments.append("已按两路原件核算，旧材料中存在差异的项目包括"+"、".join(differences)+"。")
    if review["method"]=="events":
        comments.append("按业务发生记录逐笔核对，同源副本只计一次。")
        for key,label in (("revised","按有效更正版核算"),("disputed","与旧汇总表有差异，以核对后的明细试算"),
                          ("excluded_origins","已剔除不可靠来源，另有足够的独立记录")):
            if review[key]:
                comments.append("、".join(specs[k]["label"] for k in review[key])+label+"。")
    if 'controls'in review:
        covered=review['controls']
        comments.append('核对仅限委托列明的渠道及期间，未登记的业务仍可能遗漏。')
        used=[specs[k]['label']for k,z in sorted(covered.items())if z.get('released') and 'independent'in z]
        if used:comments.append('已按独立账户收支复核'+'、'.join(used)+'。')
        pending=[specs[k]['label']for k,z in sorted(covered.items())if z.get('substituted')]
        if pending:comments.append('尚无渠道证明，仅核对了独立账户收支的项目为'+'、'.join(pending)+'。')
    def query(fields):
        for k in sorted(fields):
            if k not in payload["issues"]:
                payload["issues"][k]=bad[k]
                spec=specs[k]
                limit=spec.get("floor") if bad[k]=="below_floor" else spec.get("ceiling") if bad[k]=="above_ceiling" else None
                label=spec["label"]+("（界限 "+limit+"）" if limit is not None else "")
                blocked=[o["label"] for o in sel.get("params",{}).get("outputs",[]) if
                         o["key"] not in payload["excluded"] and k in payload.get("dependencies",{}).get(o["key"],[])]
                reason=bad[k];other=review.get('controls',{}).get(k,{}).get('issues',[])
                task='。'.join([BLOCK[reason] if reason in BLOCK else WHY[reason]]+[BLOCK[j]for j in other if j!=reason])
                comments.append(label+"，"+explain(review,k)+task+"。"+("暂缓"+"、".join(blocked)+"。" if blocked else ""))
    def stop(reason):
        payload["reason"]=reason
        comments.append(WHY.get(reason,"依据未能通过核对，请联系复核人员")+"。")
        return payload
    if sel["status"]!="simulation":
        query(sel.get("missing",[]))
        return stop("overlap" if sel["reason"]=="conflict" else sel["reason"])
    outputs=sel["params"]["outputs"]
    active=deps[(sel["id"],sel["version"])]
    payload["dependencies"]=active
    selected=next(c for c in cards if (c["id"],c["version"])==(sel["id"],sel["version"]))
    payload["period"]=[selected["start"],selected["end"]]
    payload["evidence_scope"]=sorted(set(selected["conditions"]).union(*[set(g) for g in selected["exceptions"]]))
    values=payload["values"]
    if not outputs:
        require(mode=="report","objective")
        payload.update(status="complete",reason="criteria_met")
        comments.append("在已核对的条件和例外范围内满足要求，无需进行数值计算。")
        return payload
    missing,eligible,dimensions = set(),[],set()
    for o in outputs:
        k=o["key"]
        optional=o.get("when",{})
        if any(t in facts and facts[t]!=v for t,v in optional.items()):
            payload["excluded"].append(k)
            comments.append(o["label"]+"未满足前提，已排除。")
            continue
        eligible.append(k)
        pending = set(active[k])-facts.keys()
        if pending:
            missing.update(pending)
            allowed=pack.get("allow_advisory") is True and order.get("purpose")=="advisory"
            preview=estimate(o,order,specs,facts,pending,bad,trace) if allowed else None
            if preview:
                payload.setdefault("conditional",{})[k]=preview
            continue
        if any(facts[a]>facts[b] if specs[a]["unit"]=="date" else Decimal(facts[a])>Decimal(facts[b])
               for a,b in o.get("ordered",[])):
            comments.append(o["label"]+"所用数据"+WHY["ordering"]+"。")
            payload["issues"]["output."+k]="ordering"
            continue
        if "different" in o:
            a,b = o["different"]
            result="yes" if facts[a]!=facts[b] else "no"
            dimensions.add(None)
            display="有差异" if result=="yes" else "无差异"
        else:
            try:
                result=formulas.calculate(o["expr"],facts,o["scale"])
            except (ValueError,ArithmeticError):
                payload["issues"]["output."+k]="calculation"
                comments.append(o["label"]+"，"+WHY["calculation"]+"。")
                continue
            payload["checked"].append(k)
            dimensions.add((o["unit"],o["scale"]))
            display=result+(" 天" if o["unit"]=="day" else ("" if o["unit"]=="1" else " "+o["unit"]))
        values[k]=result
        comments.append(o["label"]+"为"+display+"。")
    query(missing)
    for o in outputs:
        entry=payload.get("conditional",{}).get(o["key"])
        if entry:
            unit={"day":"天","1":""}.get(entry["unit"],entry["unit"])
            comments.append("仅供条件试算。若"+"、".join(entry["conditions"])+"，"+o["label"]+"为"+entry["value"]+unit+"。该条件尚未核实，不计入已确认结果。")
    if not eligible:
        return stop("no_option")
    if not values:
        payload["reason"]="pending"
        return payload
    if len(values)!=len(eligible):
        payload.update(status="partial",reason="pending")
        if mode!="report":
            comments.append(WHY["comparison"]+"。")
        return payload
    if mode!="report":
        if len(dimensions)!=1 or None in dimensions:
            payload.update(status="partial")
            return stop("incomparable")
        target=(min if mode=="min" else max)(Decimal(v) for v in values.values())
        payload["decision"]=sorted(k for k,v in values.items() if Decimal(v)==target)
        names=[o["label"] for o in outputs if o["key"] in payload["decision"]]
        comments.append(("数值最低" if mode=="min" else "数值最高")+"的可用方案为"+"、".join(names)+("，数值并列" if len(names)>1 else "")+"。")
    payload.update(status="complete",reason="settled")
    return payload

def view(record):
    """Transient detail only, rendered from the same computed result."""
    sel=record["selection"]
    note="内部模拟，未签发。"
    if sel["status"]=="simulation":
        note+="依据 "+sel["id"]+" / "+sel["version"]+"，适用期 "+" 至 ".join(record["period"])+"。"
    result=dict(status=record["status"],body=note+"".join(record["notes"]),
                values=dict(record["values"]),decision=list(record["decision"]))
    if record.get("conditional"):result["conditional"]=record["conditional"]
    return result
