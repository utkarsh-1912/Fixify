// Starting points for the Code Sandbox.

export const templates = {
  python: `# Standard template to parse a FIX message in Python
import re

raw_fix = "8=FIX.4.2|9=82|35=D|49=SENDER|56=TARGET|34=102|11=ORD_99|55=AAPL|54=1|38=100|44=175.50|10=084|"

print("FIX MESSAGE STRING:")
print(raw_fix)
print("\\nEXTRACTED PARSED FIELDS:")

fields = re.split(r'[\\x01|]', raw_fix)
for item in filter(None, fields):
    if '=' in item:
        tag, val = item.split('=', 1)
        print(f"Tag {tag.rjust(5)} --> {val}")
`,
  cpp: `// Standard template to parse a FIX message in C++
#include <iostream>
#include <string>
#include <sstream>
#include <vector>

using namespace std;

int main() {
    string raw_fix = "8=FIX.4.2|9=82|35=D|49=SENDER|56=TARGET|34=102|11=ORD_99|55=AAPL|54=1|38=100|44=175.50|10=084|";
    cout << "FIX MESSAGE STRING:\\n" << raw_fix << "\\n\\n";
    cout << "EXTRACTED PARSED FIELDS:\\n";
    
    stringstream ss(raw_fix);
    string field;
    while (getline(ss, field, '|')) {
        size_t eq_idx = field.find('=');
        if (eq_idx != string::npos) {
            string tag = field.substr(0, eq_idx);
            string val = field.substr(eq_idx + 1);
            cout << "Tag " << tag << " --> " << val << endl;
        }
    }
    return 0;
}
`,
  java: `// Standard template to parse a FIX message in Java
public class Main {
    public static void main(String[] args) {
        String rawFix = "8=FIX.4.2|9=82|35=D|49=SENDER|56=TARGET|34=102|11=ORD_99|55=AAPL|54=1|38=100|44=175.50|10=084|";
        System.out.println("FIX MESSAGE STRING:\\n" + rawFix + "\\n");
        System.out.println("EXTRACTED PARSED FIELDS:");
        
        String[] fields = rawFix.split("\\\\|");
        for (String field : fields) {
            String[] kv = field.split("=");
            if (kv.length == 2) {
                System.out.println("Tag " + String.format("%5s", kv[0]) + " --> " + kv[1]);
            }
        }
    }
}
`
};

// What Clear leaves behind.
export const skeletons = {
  python:
`# Write your solution here
import sys

def main():
    pass

if __name__ == '__main__':
    main()
`,
  cpp:
`// Write your solution here
#include <bits/stdc++.h>
using namespace std;

int main() {
    ios_base::sync_with_stdio(false);
    cin.tie(NULL);

    // your code here

    return 0;
}
`,
  java:
`// Write your solution here
import java.util.*;
import java.io.*;

public class Main {
    public static void main(String[] args) throws Exception {
        Scanner sc = new Scanner(System.in);

        // your code here
    }
}
`,
};

export const defaultDescription = `# Practice task: FIX Message Parsing

## Objective
Write a function or program that parses a raw FIX message string, extracts each tag-value pair, and prints it.

## Input format
The program reads the raw FIX message from standard input (stdin).
Example input:
8=FIX.4.2|9=82|35=D|49=SENDER|56=TARGET|34=102|11=ORD_99|55=AAPL|54=1|38=100|44=175.50|10=084|

## Output format
Print each tag and value on a new line:
Tag 8 ➔ FIX.4.2
Tag 9 ➔ 82
Tag 35 ➔ D
...

## Delimiters
- Handle Pipe (|) character as a delimiter.
- Handle SOH (ASCII 0x01) as a delimiter.
`;
