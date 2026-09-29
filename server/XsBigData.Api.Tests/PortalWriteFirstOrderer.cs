using System.Reflection;
using Xunit;
using Xunit.Abstractions;
using Xunit.Sdk;

namespace XsBigData.Api.Tests;

/// <summary>
/// 门户写路径用例排序器(2026-09-29 批次 B):门户写请求的防伪令牌对由
/// /api/portal/auth/state 在会话建立时签发,与共享 Host 上后续用例的签发序列存在
/// 顺序耦合(同类内非首个门户会话的写请求会被判 swapped)。带 [PortalWriteTest]
/// 的用例排到同类最前,先写后读,消除顺序敏感。
/// </summary>
[AttributeUsage(AttributeTargets.Method, AllowMultiple = false)]
public sealed class PortalWriteTestAttribute : Attribute;

public sealed class PortalWriteFirstOrderer : ITestCaseOrderer
{
    public IEnumerable<TTestCase> OrderTestCases<TTestCase>(IEnumerable<TTestCase> testCases)
        where TTestCase : ITestCase
    {
        var result = testCases.ToList();
        result.Sort((a, b) =>
        {
            var pa = PortalWrite(a, typeof(PortalWriteTestAttribute));
            var pb = PortalWrite(b, typeof(PortalWriteTestAttribute));
            if (pa != pb)
            {
                return pa ? -1 : 1;
            }

            return string.Compare(
                a.TestMethod.TestClass.Class.Name + a.TestMethod.Method.Name,
                b.TestMethod.TestClass.Class.Name + b.TestMethod.Method.Name,
                StringComparison.Ordinal);
        });
        return result;

        static bool PortalWrite(ITestCase tc, Type attributeType) =>
            tc.TestMethod.Method.GetCustomAttributes(attributeType).Any();
    }
}
