# Google's IFEval checker, strict, on saved answers: python ifeval_score.py  scores every file in out/ifeval and writes
# out/ifeval_summary.json. (--setup fetches the sentence splitter it needs; setup.js calls that.)
import glob, json, os, sys, tempfile
DIR = os.environ.get('BENCH_DIR') or os.path.join(tempfile.gettempdir(), 'breeze-prompt-bench')
at = lambda *p: os.path.join(DIR, *p)
sys.path[:0] = [at('pydeps'), at('data')]
import langdetect; langdetect.DetectorFactory.seed = 0  # its guess is random otherwise, and two checks use it
import nltk; nltk.data.path.insert(0, at('data', 'nltk'))
if '--setup' in sys.argv:
    for p in ('punkt', 'punkt_tab'): nltk.download(p, download_dir=at('data', 'nltk'), quiet=True)
    sys.exit()
from instruction_following_eval import evaluation_lib as ev
keys = {x.key: x for x in ev.read_prompt_list(at('data', 'ifeval.jsonl'))}
out = {}
for f in sorted(glob.glob(at('out', 'ifeval', '*.json'))):
    rows = [r for r in json.load(open(f, encoding='utf8')) if r.get('text')]
    res = [(r['key'], ev.test_instruction_following_strict(keys[r['key']], {keys[r['key']].prompt: r['text']})) for r in rows]
    followed = [x for _, o in res for x in o.follow_instruction_list]
    out[os.path.basename(f)[:-5]] = s = {'prompts': len(res), 'passed': sum(o.follow_all_instructions for _, o in res), 'instructions': len(followed), 'followed': sum(followed), 'failedPromptKeys': [k for k, o in res if not o.follow_all_instructions]}
    print(os.path.basename(f), 'prompts', s['passed'], '/', s['prompts'], 'instructions', s['followed'], '/', s['instructions'])
json.dump(out, open(at('out', 'ifeval_summary.json'), 'w'))
