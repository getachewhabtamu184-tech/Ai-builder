"""Export a built AI as a runnable project in many programming languages (zip), plus API snippets.

Every exported project is standalone: it reads `system_prompt.txt` and calls the Gemini REST API directly, with the
key taken from the GEMINI_API_KEY environment variable (never hardcoded).
"""
from __future__ import annotations

import io
import re
import zipfile
from typing import Any, Callable

from ..config import settings
from . import builder

ALIASES = {
    "python": "python", "py": "python", "fastapi": "python",
    "node": "node", "nodejs": "node", "javascript": "node", "js": "node",
    "typescript": "typescript", "ts": "typescript",
    "kotlin": "kotlin", "kt": "kotlin",
    "java": "java",
    "dart": "dart", "flutter": "dart",
    "cpp": "cpp", "c++": "cpp", "c": "cpp",
    "csharp": "csharp", "c#": "csharp", "cs": "csharp", "dotnet": "csharp",
    "php": "php",
    "go": "go", "golang": "go",
    "sql": "sql",
}
SUPPORTED = ["python", "node", "typescript", "kotlin", "java", "dart", "cpp", "csharp", "php", "go", "sql"]

ENV_EXAMPLE = "GEMINI_API_KEY=your_key_here\nGEMINI_MODEL=__MODEL__\n"

# ---------------------------------------------------------------- templates (raw strings, tokens: __MODEL__ __NAME__)

PY_MAIN = r"""import os
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

SYSTEM = Path(__file__).with_name("system_prompt.txt").read_text(encoding="utf-8")
MODEL = os.getenv("GEMINI_MODEL", "__MODEL__")
KEY = os.getenv("GEMINI_API_KEY", "")
URL = f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent"

app = FastAPI(title="__NAME__")


class Turn(BaseModel):
    role: str  # "user" or "model"
    text: str


class ChatIn(BaseModel):
    message: str
    history: list[Turn] = []


@app.post("/chat")
def chat(body: ChatIn):
    if not KEY:
        raise HTTPException(500, "GEMINI_API_KEY is not set")
    contents = [{"role": t.role, "parts": [{"text": t.text}]} for t in body.history]
    contents.append({"role": "user", "parts": [{"text": body.message}]})
    r = httpx.post(
        URL,
        headers={"x-goog-api-key": KEY},
        timeout=60,
        json={"systemInstruction": {"parts": [{"text": SYSTEM}]}, "contents": contents},
    )
    if r.status_code != 200:
        raise HTTPException(502, "The AI service returned an error")
    try:
        return {"reply": r.json()["candidates"][0]["content"]["parts"][0]["text"]}
    except (KeyError, IndexError):
        raise HTTPException(502, "Empty answer from the AI service")
"""

NODE_SERVER = r"""import http from "node:http";
import { readFileSync } from "node:fs";

const SYSTEM = readFileSync(new URL("./system_prompt.txt", import.meta.url), "utf8");
const MODEL = process.env.GEMINI_MODEL || "__MODEL__";
const KEY = process.env.GEMINI_API_KEY;
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

if (!KEY) {
  console.error("Set GEMINI_API_KEY");
  process.exit(1);
}

async function ask(message, history = []) {
  const contents = [
    ...history.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
    { role: "user", parts: [{ text: message }] },
  ];
  const r = await fetch(GEMINI_URL, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": KEY },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents }),
  });
  if (!r.ok) throw new Error(`Gemini error ${r.status}`);
  const data = await r.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}

const server = http.createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/chat") {
    res.writeHead(404).end();
    return;
  }
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1e6) return res.writeHead(413).end();
  }
  try {
    const { message, history } = JSON.parse(raw);
    const reply = await ask(String(message ?? ""), Array.isArray(history) ? history : []);
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ reply }));
  } catch (e) {
    res.writeHead(502, { "content-type": "application/json" }).end(JSON.stringify({ error: "AI request failed" }));
  }
});

server.listen(process.env.PORT || 3000, () => console.log("__NAME__ listening on http://localhost:" + (process.env.PORT || 3000)));
"""

NODE_PKG = r"""{
  "name": "__SLUG__",
  "version": "1.0.0",
  "type": "module",
  "private": true,
  "scripts": { "start": "node --env-file=.env server.mjs" },
  "engines": { "node": ">=20" }
}
"""

TS_INDEX = r"""import { readFileSync } from "node:fs";
import * as readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

type Turn = { role: "user" | "model"; text: string };

const SYSTEM = readFileSync("system_prompt.txt", "utf8");
const MODEL = process.env.GEMINI_MODEL ?? "__MODEL__";
const KEY = process.env.GEMINI_API_KEY;
const URL_ = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

async function ask(history: Turn[]): Promise<string> {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": KEY ?? "" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: history.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
    }),
  });
  if (!r.ok) throw new Error(`Gemini error ${r.status}`);
  const data: any = await r.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}

async function main() {
  if (!KEY) {
    console.error("Set GEMINI_API_KEY");
    process.exit(1);
  }
  const rl = readline.createInterface({ input, output });
  const history: Turn[] = [];
  console.log("__NAME__ ready. Empty line to quit.");
  while (true) {
    const line = (await rl.question("> ")).trim();
    if (!line) break;
    history.push({ role: "user", text: line });
    try {
      const reply = await ask(history.slice(-20));
      history.push({ role: "model", text: reply });
      console.log(reply);
    } catch (e) {
      history.pop();
      console.log("Error:", (e as Error).message);
    }
  }
  rl.close();
}

main();
"""

TS_PKG = r"""{
  "name": "__SLUG__",
  "version": "1.0.0",
  "private": true,
  "scripts": { "start": "tsx --env-file=.env index.ts" },
  "devDependencies": { "@types/node": "^22.0.0", "tsx": "^4.19.0", "typescript": "^5.6.0" }
}
"""

TS_CONFIG = r"""{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true
  }
}
"""

KOTLIN_MAIN = r"""import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import java.io.File
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

private fun textPart(text: String) = JsonObject().apply { addProperty("text", text) }

fun main() {
    val key = System.getenv("GEMINI_API_KEY")
    if (key.isNullOrEmpty()) {
        System.err.println("Set GEMINI_API_KEY")
        return
    }
    val model = System.getenv("GEMINI_MODEL") ?: "__MODEL__"
    val system = File("system_prompt.txt").readText()
    val url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent"
    val client = HttpClient.newHttpClient()

    println("__NAME__ ready. Empty line to quit.")
    while (true) {
        print("> ")
        val line = readlnOrNull()?.trim().orEmpty()
        if (line.isEmpty()) break

        val body = JsonObject().apply {
            add("systemInstruction", JsonObject().apply { add("parts", JsonArray().apply { add(textPart(system)) }) })
            add("contents", JsonArray().apply {
                add(JsonObject().apply {
                    addProperty("role", "user")
                    add("parts", JsonArray().apply { add(textPart(line)) })
                })
            })
        }
        val request = HttpRequest.newBuilder(URI.create(url))
            .timeout(Duration.ofSeconds(60))
            .header("content-type", "application/json")
            .header("x-goog-api-key", key)
            .POST(HttpRequest.BodyPublishers.ofString(body.toString()))
            .build()
        val response = client.send(request, HttpResponse.BodyHandlers.ofString())
        if (response.statusCode() != 200) {
            println("Error " + response.statusCode())
            continue
        }
        val text = JsonParser.parseString(response.body()).asJsonObject
            .getAsJsonArray("candidates")[0].asJsonObject
            .getAsJsonObject("content")
            .getAsJsonArray("parts")[0].asJsonObject
            .get("text").asString
        println(text)
    }
}
"""

KOTLIN_GRADLE = r"""plugins {
    kotlin("jvm") version "2.0.21"
    application
}

repositories { mavenCentral() }

dependencies { implementation("com.google.code.gson:gson:2.11.0") }

kotlin { jvmToolchain(17) }

application { mainClass.set("MainKt") }

tasks.named<JavaExec>("run") { standardInput = System.`in` }
"""

KOTLIN_SETTINGS = 'rootProject.name = "__SLUG__"\n'

JAVA_MAIN = r"""package com.aibuilder;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Scanner;

public class Main {
    private static JsonObject textPart(String text) {
        JsonObject o = new JsonObject();
        o.addProperty("text", text);
        return o;
    }

    public static void main(String[] args) throws Exception {
        String key = System.getenv("GEMINI_API_KEY");
        if (key == null || key.isEmpty()) {
            System.err.println("Set GEMINI_API_KEY");
            System.exit(1);
        }
        String model = System.getenv().getOrDefault("GEMINI_MODEL", "__MODEL__");
        String system = Files.readString(Path.of("system_prompt.txt"));
        String url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent";
        HttpClient client = HttpClient.newHttpClient();
        Scanner in = new Scanner(System.in);

        System.out.println("__NAME__ ready. Empty line to quit.");
        while (true) {
            System.out.print("> ");
            if (!in.hasNextLine()) break;
            String line = in.nextLine().trim();
            if (line.isEmpty()) break;

            JsonObject sys = new JsonObject();
            JsonArray sysParts = new JsonArray();
            sysParts.add(textPart(system));
            sys.add("parts", sysParts);

            JsonObject turn = new JsonObject();
            turn.addProperty("role", "user");
            JsonArray turnParts = new JsonArray();
            turnParts.add(textPart(line));
            turn.add("parts", turnParts);
            JsonArray contents = new JsonArray();
            contents.add(turn);

            JsonObject body = new JsonObject();
            body.add("systemInstruction", sys);
            body.add("contents", contents);

            HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofSeconds(60))
                    .header("content-type", "application/json")
                    .header("x-goog-api-key", key)
                    .POST(HttpRequest.BodyPublishers.ofString(body.toString()))
                    .build();
            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                System.out.println("Error " + response.statusCode());
                continue;
            }
            String text = JsonParser.parseString(response.body()).getAsJsonObject()
                    .getAsJsonArray("candidates").get(0).getAsJsonObject()
                    .getAsJsonObject("content")
                    .getAsJsonArray("parts").get(0).getAsJsonObject()
                    .get("text").getAsString();
            System.out.println(text);
        }
    }
}
"""

JAVA_POM = r"""<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 http://maven.apache.org/xsd/maven-4.0.0.xsd">
  <modelVersion>4.0.0</modelVersion>
  <groupId>com.aibuilder</groupId>
  <artifactId>__SLUG__</artifactId>
  <version>1.0.0</version>
  <properties>
    <maven.compiler.release>17</maven.compiler.release>
    <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>
  </properties>
  <dependencies>
    <dependency>
      <groupId>com.google.code.gson</groupId>
      <artifactId>gson</artifactId>
      <version>2.11.0</version>
    </dependency>
  </dependencies>
  <build>
    <plugins>
      <plugin>
        <groupId>org.codehaus.mojo</groupId>
        <artifactId>exec-maven-plugin</artifactId>
        <version>3.3.0</version>
        <configuration>
          <mainClass>com.aibuilder.Main</mainClass>
        </configuration>
      </plugin>
    </plugins>
  </build>
</project>
"""

DART_MAIN = r"""import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

Future<void> main() async {
  final key = Platform.environment['GEMINI_API_KEY'];
  if (key == null || key.isEmpty) {
    stderr.writeln('Set GEMINI_API_KEY');
    exit(1);
  }
  final model = Platform.environment['GEMINI_MODEL'] ?? '__MODEL__';
  final system = File('system_prompt.txt').readAsStringSync();
  final url = Uri.parse(
      'https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent');

  stdout.writeln('__NAME__ ready. Empty line to quit.');
  while (true) {
    stdout.write('> ');
    final line = (stdin.readLineSync() ?? '').trim();
    if (line.isEmpty) break;

    final res = await http.post(
      url,
      headers: {'content-type': 'application/json', 'x-goog-api-key': key},
      body: jsonEncode({
        'systemInstruction': {
          'parts': [
            {'text': system}
          ]
        },
        'contents': [
          {
            'role': 'user',
            'parts': [
              {'text': line}
            ]
          }
        ],
      }),
    );
    if (res.statusCode != 200) {
      print('Error ${res.statusCode}');
      continue;
    }
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    final text = data['candidates']?[0]?['content']?['parts']?[0]?['text'];
    print(text ?? '(no answer)');
  }
}
"""

DART_PUBSPEC = r"""name: __SNAKE__
description: __NAME__ (built with AI Builder AI)
version: 1.0.0
publish_to: none
environment:
  sdk: ^3.3.0
dependencies:
  http: ^1.2.0
"""

CPP_MAIN = r"""#include <curl/curl.h>
#include <nlohmann/json.hpp>

#include <cstdlib>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>

using json = nlohmann::json;

static size_t write_cb(char* ptr, size_t size, size_t nmemb, void* userdata) {
    static_cast<std::string*>(userdata)->append(ptr, size * nmemb);
    return size * nmemb;
}

static std::string read_file(const std::string& path) {
    std::ifstream in(path);
    std::stringstream ss;
    ss << in.rdbuf();
    return ss.str();
}

int main() {
    const char* key = std::getenv("GEMINI_API_KEY");
    if (!key || !*key) {
        std::cerr << "Set GEMINI_API_KEY\n";
        return 1;
    }
    const char* model_env = std::getenv("GEMINI_MODEL");
    std::string model = model_env ? model_env : "__MODEL__";
    std::string system = read_file("system_prompt.txt");
    std::string url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent";

    curl_global_init(CURL_GLOBAL_DEFAULT);
    std::cout << "__NAME__ ready. Empty line to quit.\n";
    std::string line;
    while (true) {
        std::cout << "> " << std::flush;
        if (!std::getline(std::cin, line) || line.empty()) break;

        json sys_part = json::object();
        sys_part["text"] = system;
        json user_part = json::object();
        user_part["text"] = line;
        json turn = json::object();
        turn["role"] = "user";
        turn["parts"] = json::array({user_part});

        json body = json::object();
        body["systemInstruction"] = json::object({{"parts", json::array({sys_part})}});
        body["contents"] = json::array({turn});
        std::string payload = body.dump();

        std::string response;
        CURL* curl = curl_easy_init();
        curl_slist* headers = nullptr;
        headers = curl_slist_append(headers, "content-type: application/json");
        std::string key_header = std::string("x-goog-api-key: ") + key;
        headers = curl_slist_append(headers, key_header.c_str());
        curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
        curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
        curl_easy_setopt(curl, CURLOPT_POSTFIELDS, payload.c_str());
        curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, write_cb);
        curl_easy_setopt(curl, CURLOPT_WRITEDATA, &response);
        curl_easy_setopt(curl, CURLOPT_TIMEOUT, 60L);
        CURLcode rc = curl_easy_perform(curl);
        long status = 0;
        curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &status);
        curl_slist_free_all(headers);
        curl_easy_cleanup(curl);

        if (rc != CURLE_OK || status != 200) {
            std::cout << "Error " << status << "\n";
            continue;
        }
        json data = json::parse(response, nullptr, false);
        try {
            std::cout << data.at("candidates").at(0).at("content").at("parts").at(0).at("text").get<std::string>()
                      << "\n";
        } catch (const std::exception&) {
            std::cout << "(no answer)\n";
        }
    }
    curl_global_cleanup();
    return 0;
}
"""

CPP_CMAKE = r"""cmake_minimum_required(VERSION 3.16)
project(__SNAKE__ CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(CURL REQUIRED)

include(FetchContent)
FetchContent_Declare(json URL https://github.com/nlohmann/json/releases/download/v3.11.3/json.tar.xz)
FetchContent_MakeAvailable(json)

add_executable(ai main.cpp)
target_link_libraries(ai PRIVATE CURL::libcurl nlohmann_json::nlohmann_json)
"""

CS_PROGRAM = r"""using System.Net.Http.Json;
using System.Text.Json;

var key = Environment.GetEnvironmentVariable("GEMINI_API_KEY");
if (string.IsNullOrEmpty(key))
{
    Console.Error.WriteLine("Set GEMINI_API_KEY");
    return 1;
}
var model = Environment.GetEnvironmentVariable("GEMINI_MODEL") ?? "__MODEL__";
var system = File.ReadAllText("system_prompt.txt");
var url = $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent";

using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(60) };
http.DefaultRequestHeaders.Add("x-goog-api-key", key);

Console.WriteLine("__NAME__ ready. Empty line to quit.");
while (true)
{
    Console.Write("> ");
    var line = (Console.ReadLine() ?? "").Trim();
    if (line.Length == 0) break;

    var body = new
    {
        systemInstruction = new { parts = new[] { new { text = system } } },
        contents = new[] { new { role = "user", parts = new[] { new { text = line } } } },
    };
    var res = await http.PostAsJsonAsync(url, body);
    if (!res.IsSuccessStatusCode)
    {
        Console.WriteLine($"Error {(int)res.StatusCode}");
        continue;
    }
    using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
    var text = doc.RootElement.GetProperty("candidates")[0]
        .GetProperty("content").GetProperty("parts")[0].GetProperty("text").GetString();
    Console.WriteLine(text);
}
return 0;
"""

CS_PROJ = r"""<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net8.0</TargetFramework>
    <ImplicitUsings>enable</ImplicitUsings>
    <Nullable>enable</Nullable>
    <AssemblyName>__PASCAL__</AssemblyName>
  </PropertyGroup>
  <ItemGroup>
    <None Update="system_prompt.txt" CopyToOutputDirectory="PreserveNewest" />
  </ItemGroup>
</Project>
"""

PHP_INDEX = r"""<?php
// __NAME__ (built with AI Builder AI). Run: php index.php
$key = getenv('GEMINI_API_KEY');
if (!$key) {
    fwrite(STDERR, "Set GEMINI_API_KEY\n");
    exit(1);
}
$model = getenv('GEMINI_MODEL') ?: '__MODEL__';
$system = file_get_contents(__DIR__ . '/system_prompt.txt');
$url = "https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent";

echo "__NAME__ ready. Empty line to quit.\n";
while (true) {
    echo "> ";
    $line = trim((string) fgets(STDIN));
    if ($line === '') {
        break;
    }
    $payload = json_encode([
        'systemInstruction' => ['parts' => [['text' => $system]]],
        'contents' => [['role' => 'user', 'parts' => [['text' => $line]]]],
    ]);
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 60,
        CURLOPT_HTTPHEADER => ['content-type: application/json', "x-goog-api-key: $key"],
        CURLOPT_POSTFIELDS => $payload,
    ]);
    $res = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($code !== 200) {
        echo "Error $code\n";
        continue;
    }
    $data = json_decode($res, true);
    echo ($data['candidates'][0]['content']['parts'][0]['text'] ?? '(no answer)') . "\n";
}
"""

GO_MAIN = r"""package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

type part struct {
	Text string `json:"text"`
}

type content struct {
	Role  string `json:"role,omitempty"`
	Parts []part `json:"parts"`
}

type request struct {
	SystemInstruction content   `json:"systemInstruction"`
	Contents          []content `json:"contents"`
}

type response struct {
	Candidates []struct {
		Content content `json:"content"`
	} `json:"candidates"`
}

func main() {
	key := os.Getenv("GEMINI_API_KEY")
	if key == "" {
		fmt.Fprintln(os.Stderr, "Set GEMINI_API_KEY")
		os.Exit(1)
	}
	model := os.Getenv("GEMINI_MODEL")
	if model == "" {
		model = "__MODEL__"
	}
	system, err := os.ReadFile("system_prompt.txt")
	if err != nil {
		fmt.Fprintln(os.Stderr, "Cannot read system_prompt.txt:", err)
		os.Exit(1)
	}
	url := "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent"
	client := &http.Client{Timeout: 60 * time.Second}
	in := bufio.NewScanner(os.Stdin)

	fmt.Println("__NAME__ ready. Empty line to quit.")
	for {
		fmt.Print("> ")
		if !in.Scan() {
			break
		}
		line := strings.TrimSpace(in.Text())
		if line == "" {
			break
		}
		payload, _ := json.Marshal(request{
			SystemInstruction: content{Parts: []part{{Text: string(system)}}},
			Contents:          []content{{Role: "user", Parts: []part{{Text: line}}}},
		})
		req, _ := http.NewRequest("POST", url, bytes.NewReader(payload))
		req.Header.Set("content-type", "application/json")
		req.Header.Set("x-goog-api-key", key)
		res, err := client.Do(req)
		if err != nil {
			fmt.Println("Error:", err)
			continue
		}
		raw, _ := io.ReadAll(res.Body)
		res.Body.Close()
		if res.StatusCode != 200 {
			fmt.Println("Error", res.StatusCode)
			continue
		}
		var out response
		if json.Unmarshal(raw, &out) != nil || len(out.Candidates) == 0 || len(out.Candidates[0].Content.Parts) == 0 {
			fmt.Println("(no answer)")
			continue
		}
		fmt.Println(out.Candidates[0].Content.Parts[0].Text)
	}
}
"""

SQL_SCHEMA = r"""-- Data schema for storing conversations of "__NAME__" (PostgreSQL syntax).
-- For SQLite: replace BIGSERIAL with INTEGER PRIMARY KEY AUTOINCREMENT and TIMESTAMPTZ DEFAULT now() with TEXT DEFAULT CURRENT_TIMESTAMP.

CREATE TABLE users (
    id           BIGSERIAL PRIMARY KEY,
    email        TEXT UNIQUE NOT NULL,
    display_name TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE conversations (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title      TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_conversations_user ON conversations(user_id, created_at DESC);

CREATE TABLE messages (
    id              BIGSERIAL PRIMARY KEY,
    conversation_id BIGINT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role            TEXT NOT NULL CHECK (role IN ('user', 'model')),
    content         TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_messages_conversation ON messages(conversation_id, id);

CREATE TABLE feedback (
    id         BIGSERIAL PRIMARY KEY,
    message_id BIGINT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    rating     SMALLINT NOT NULL CHECK (rating IN (-1, 1)),
    comment    TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Example: last 20 messages of a conversation, oldest first
-- SELECT role, content FROM (
--   SELECT * FROM messages WHERE conversation_id = 1 ORDER BY id DESC LIMIT 20
-- ) recent ORDER BY id;
"""

# ---------------------------------------------------------------- per-language layout

RUN_STEPS = {
    "python": "pip install -r requirements.txt\nuvicorn main:app --reload --env-file .env\n# then: POST http://localhost:8000/chat  {\"message\": \"Hello\"}",
    "node": "npm start\n# then: POST http://localhost:3000/chat  {\"message\": \"Hello\"}   (needs Node.js 20+)",
    "typescript": "npm install\nnpm start   # needs Node.js 20+",
    "kotlin": "gradle run --console=plain   # needs JDK 17 and Gradle; export the variables from .env first",
    "java": "mvn -q compile exec:java   # needs JDK 17 and Maven; export the variables from .env first",
    "dart": "dart pub get\ndart run bin/main.dart   # export the variables from .env first",
    "cpp": "cmake -S . -B build && cmake --build build\ncd build && cp ../system_prompt.txt . && ./ai   # needs libcurl dev files",
    "csharp": "dotnet run   # needs .NET 8; export the variables from .env first",
    "php": "php index.php   # needs PHP 8 with the curl extension; export the variables from .env first",
    "go": "go run .   # needs Go 1.21+; export the variables from .env first",
    "sql": "psql -d yourdb -f schema.sql",
}


def _files(lang: str) -> dict[str, str]:
    if lang == "python":
        return {"main.py": PY_MAIN, "requirements.txt": "fastapi>=0.115\nuvicorn[standard]>=0.30\nhttpx>=0.27\n"}
    if lang == "node":
        return {"server.mjs": NODE_SERVER, "package.json": NODE_PKG}
    if lang == "typescript":
        return {"index.ts": TS_INDEX, "package.json": TS_PKG, "tsconfig.json": TS_CONFIG}
    if lang == "kotlin":
        return {
            "src/main/kotlin/Main.kt": KOTLIN_MAIN,
            "build.gradle.kts": KOTLIN_GRADLE,
            "settings.gradle.kts": KOTLIN_SETTINGS,
        }
    if lang == "java":
        return {"src/main/java/com/aibuilder/Main.java": JAVA_MAIN, "pom.xml": JAVA_POM}
    if lang == "dart":
        return {"bin/main.dart": DART_MAIN, "pubspec.yaml": DART_PUBSPEC}
    if lang == "cpp":
        return {"main.cpp": CPP_MAIN, "CMakeLists.txt": CPP_CMAKE}
    if lang == "csharp":
        return {"Program.cs": CS_PROGRAM, "__SLUG__.csproj": CS_PROJ}
    if lang == "php":
        return {"index.php": PHP_INDEX}
    if lang == "go":
        return {"main.go": GO_MAIN, "go.mod": "module __SNAKE__\n\ngo 1.21\n"}
    if lang == "sql":
        return {"schema.sql": SQL_SCHEMA}
    raise ValueError(lang)


def normalize_language(language: str) -> str | None:
    return ALIASES.get(language.strip().lower())


def _names(name: str) -> dict[str, str]:
    safe = re.sub(r"[^A-Za-z0-9 _-]", "", name).strip() or "My AI"
    slug = re.sub(r"[^a-z0-9]+", "-", safe.lower()).strip("-") or "my-ai"
    snake = slug.replace("-", "_")
    if not snake[0].isalpha():
        snake = "ai_" + snake
    pascal = "".join(w.capitalize() for w in re.split(r"[-_ ]+", safe) if w) or "MyAI"
    if not pascal[0].isalpha():
        pascal = "Ai" + pascal
    return {"__NAME__": safe, "__SLUG__": slug, "__SNAKE__": snake, "__PASCAL__": pascal}


def _readme(project: dict[str, Any], lang: str, names: dict[str, str]) -> str:
    kind = project["ai_type"]
    notes = []
    if kind in ("agent", "rag", "data_analyst"):
        notes.append(
            f"This AI is a **{kind}** in AI Builder AI. The exported code runs its system prompt as a plain chat. "
            "Tools, document retrieval and CSV analysis need the AI Builder AI backend (use the share link or API there)."
        )
    if kind == "image_classifier":
        notes.append("This exported code handles text only. Image input needs the AI Builder AI backend (`/projects/{id}/test-image`).")
    if kind in ("text_classifier", "image_classifier"):
        notes.append("The AI replies with JSON: `{\"label\", \"confidence\", \"reason\"}`.")
    notes_md = "\n\n".join(notes)
    spec = project["spec"]
    return f"""# {names['__NAME__']}

{spec.get('goal', '')}

Built with **AI Builder AI**. Developed by Software Engineer Habtamu Getachew.

## Run it ({lang})

1. Get a Gemini API key from Google AI Studio.
2. Copy `.env.example` to `.env` and put your key in it. Never commit `.env` or hardcode the key.
3. Run:

```bash
{RUN_STEPS[lang]}
```

`system_prompt.txt` holds the AI's instructions. Edit it to change how the AI behaves.

{notes_md}
"""


def export_zip(project: dict[str, Any], language: str) -> tuple[bytes, str]:
    lang = normalize_language(language)
    if not lang:
        raise ValueError("Unsupported language. Choose one of: " + ", ".join(SUPPORTED))
    names = _names(project["name"])
    tokens = {**names, "__MODEL__": settings.model}
    root = names["__SLUG__"] + "-" + lang

    def fill(text: str) -> str:
        for k, v in tokens.items():
            text = text.replace(k, v)
        return text

    files = {fill(path): fill(body) for path, body in _files(lang).items()}
    if lang != "sql":
        files["system_prompt.txt"] = builder.effective_prompt(project)
        files[".env.example"] = fill(ENV_EXAMPLE)
        files[".gitignore"] = ".env\nbuild/\nnode_modules/\n.venv/\n__pycache__/\ntarget/\nbin/obj/\n"
    files["README.md"] = _readme(project, lang, names)

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for path, body in files.items():
            z.writestr(f"{root}/{path}", body)
    return buf.getvalue(), f"{root}.zip"


# ---------------------------------------------------------------- API snippets for the hosted share link

def api_snippets(token: str) -> dict[str, str]:
    base = settings.public_base_url.rstrip("/")
    url = f"{base}/public/{token}/chat"
    return {
        "curl": f"curl -X POST {url} \\\n  -H 'content-type: application/json' \\\n  -d '{{\"message\": \"Hello\"}}'",
        "python": (
            "import httpx\n"
            f"r = httpx.post(\"{url}\", json={{\"message\": \"Hello\"}}, timeout=60)\n"
            "print(r.json()[\"reply\"])\n"
        ),
        "javascript": (
            f"const r = await fetch(\"{url}\", {{\n"
            "  method: \"POST\",\n"
            "  headers: { \"content-type\": \"application/json\" },\n"
            "  body: JSON.stringify({ message: \"Hello\" }),\n"
            "});\n"
            "console.log((await r.json()).reply);\n"
        ),
    }
